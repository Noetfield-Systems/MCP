import {parseDocument} from 'yaml';
import {safeGet, specTools, validatedTarget} from './security.mjs';

import {resourcePath} from './resource-path.mjs';
import {bodyParams,resolveLocalObject,normalizeJsonSchema} from './managed-json-schema.mjs';

const MAX_BYTES=262144;

export function parseOpenapi(raw) {
  if(raw && typeof raw==='object' && !Array.isArray(raw)) {
    if(JSON.stringify(raw).length>MAX_BYTES)throw Error('OPENAPI_DOCUMENT_TOO_LARGE');
    return validateDocument(raw);
  }
  if(typeof raw!=='string' || !raw.trim())throw Error('OPENAPI_DOCUMENT_REQUIRED');
  if(Buffer.byteLength(raw,'utf8')>MAX_BYTES)throw Error('OPENAPI_DOCUMENT_TOO_LARGE');
  let document;
  const text=raw.trim();
  if(text.startsWith('{')){
    try{document=JSON.parse(text);}catch{throw Error('INVALID_OPENAPI_JSON');}
  } else {
    try {
      const yaml=parseDocument(text,{schema:'core',uniqueKeys:true,strict:true});
      if(yaml.errors.length)throw Error('INVALID_OPENAPI_YAML');
      document=yaml.toJS({maxAliasCount:0});
    } catch {throw Error('INVALID_OPENAPI_YAML');}
  }
  return validateDocument(document);
}
function validateDocument(doc){
  if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('INVALID_OPENAPI_DOCUMENT');
  if(!doc.paths||typeof doc.paths!=='object'||Array.isArray(doc.paths))throw Error('OPENAPI_PATHS_REQUIRED');
  if(Object.keys(doc.paths).length>250)throw Error('OPENAPI_TOO_MANY_PATHS');
  // Swagger 2 and OpenAPI 3 are both accepted as schema inputs, but only GET
  // operations with supported path/query parameters are translated.
  if(!(typeof doc.openapi==='string'&&/^3\./.test(doc.openapi))&&doc.swagger!=='2.0')throw Error('OPENAPI_VERSION_REQUIRED');
  return doc;
}
export async function resolveOpenapiInput(body){
  const url=typeof body?.spec_url==='string'?body.spec_url.trim():'';
  const input=body?.document??body?.document_text;
  if(url){
    if(input && (typeof input==='object'||String(input).trim()))throw Error('CHOOSE_SPEC_URL_OR_DOCUMENT');
    const target=validatedTarget(url);
    // Identical DNS/SSRF/redirect/timeout/size policy to GET tool calls.
    const remote=await safeGet(target.href);
    return {document:parseOpenapi(remote.body),origin:'public_https_url'};
  }
  return {document:parseOpenapi(input),origin:'pasted_or_uploaded_document'};
}
export function openapiPreview(doc,baseUrl){
  if(typeof baseUrl!=='string'||!baseUrl.trim())throw Error('PUBLIC_API_BASE_URL_REQUIRED');
  validatedTarget(baseUrl);
  const tools=specTools(doc,baseUrl);
  return {found:tools.length,tools:tools.map(({name,description,url,params})=>({name,description,url,params})),supported_methods:['GET'],max_import:30};
}

/** Opt-in write candidates use the existing fixed-target managed write contract.
 * They are not executable until the owner supplies a validated readback policy.
 * Keep the legacy GET preview/import contract unchanged.
 */
export function openapiWriteCandidates(doc,baseUrl){
  const base=validatedTarget(baseUrl);
  if(base.search||base.hash)throw Error('INVALID_WRITE_BASE_URL');
  const candidates=[],names=new Set(specTools(doc,baseUrl).map(t=>t.name));
  for(const [path,methods] of Object.entries(doc.paths)){
    if(!/^\/[A-Za-z0-9_./~{}-]+$/.test(path)||path.includes('..')||path.startsWith('//')||path.length>250)continue;
    for(const method of ['POST','PUT','PATCH','DELETE']){
      const op=methods?.[method.toLowerCase()];
      if(!op||typeof op!=='object'||op.$ref)continue;
      // Keep opt-in readback policies. Only whole declared resource segments are variable.
      let params;
      try{
       const declared=[...(Array.isArray(methods.parameters)?methods.parameters:[]),...(Array.isArray(op.parameters)?op.parameters:[])].map(p=>resolveLocalObject(p,doc));
       if(declared.some(p=>!['body','path'].includes(p.in))||declared.filter(p=>p.in==='body').length>1)continue;
       const vars=resourcePath(base.href.replace(/\/$/,'')+path).vars;
       const paths=new Map(declared.filter(p=>p.in==='path').map(p=>[p.name,p]));
       if(paths.size!==vars.length||vars.some(n=>!paths.has(n)))continue;
       const pathParams=vars.map(name=>{const p=paths.get(name),raw=doc.swagger==='2.0'?Object.fromEntries(Object.entries(p).filter(([k])=>['type','minimum','maximum','minLength','maxLength'].includes(k))):p.schema;const schema=normalizeJsonSchema(raw,doc);if(p.required!==true||!['string','integer'].includes(schema.type))throw Error('UNSUPPORTED_PATH_SCHEMA');return {name,in:'path',type:schema.type,required:true,schema}});
       const swaggerBody=declared.find(p=>p.in==='body');
       const body=op.requestBody?resolveLocalObject(op.requestBody,doc):null;
       const schema=doc.swagger==='2.0'?swaggerBody?.schema:body?.content?.['application/json']?.schema;
       if(body&&!schema||swaggerBody&&!schema||(!schema&&method!=='DELETE'))continue;
       params=[...pathParams,...(schema?bodyParams(schema,doc):[])];
       if(params.length>18||new Set(params.map(p=>p.name)).size!==params.length)continue;
      }catch{continue}
      const name=String(op.operationId||method.toLowerCase()+'_'+path.replace(/[^a-zA-Z0-9]+/g,'_')).toLowerCase().replace(/[^a-z0-9_]/g,'_').slice(0,60);
      if(!/^[a-z][a-z0-9_]{1,59}$/.test(name)||names.has(name))continue;
      const url=validatedTarget(base.href.replace(/\/$/,'')+path).href;
      if(new URL(url).origin!==base.origin)continue;
      candidates.push({name,description:String(op.summary||op.description||method+' upstream operation').slice(0,280),method,url,params});
      names.add(name);
      if(candidates.length>=30)return candidates;
    }
  }
  return candidates;
}
