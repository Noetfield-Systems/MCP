import {parseDocument} from 'yaml';
import {safeGet, specTools, validatedTarget} from './security.mjs';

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
    if(!/^\/[A-Za-z0-9_./~-]+$/.test(path)||path.includes('..')||path.startsWith('//')||path.length>250)continue;
    for(const method of ['POST','PUT','PATCH','DELETE']){
      const op=methods?.[method.toLowerCase()];
      if(!op||typeof op!=='object'||op.$ref)continue;
      // The current managed executor supports fixed URLs and flat primitive bodies only.
      const declared=[...(Array.isArray(methods.parameters)?methods.parameters:[]),...(Array.isArray(op.parameters)?op.parameters:[])];
      if(declared.some(p=>!p||p.in!=='body')||declared.filter(p=>p?.in==='body').length>1)continue;
      const swaggerBody=declared.find(p=>p.in==='body');
      const schema=doc.swagger==='2.0'?swaggerBody?.schema:op.requestBody?.content?.['application/json']?.schema;
      if(op.requestBody&&!schema||swaggerBody&&!schema||(!schema&&method!=='DELETE'))continue;
      if(schema&&(schema.$ref||schema.type!=='object'||schema.allOf||schema.oneOf||schema.anyOf||schema.additionalProperties===true||typeof schema.additionalProperties==='object'))continue;
      const properties=Object.entries(schema?.properties||{}),required=schema?.required||[];
      if(!Array.isArray(required)||required.some(k=>!Object.hasOwn(schema?.properties||{},k))||properties.length>18)continue;
      if(properties.some(([k,v])=>!v||!(/^[a-zA-Z_][\w-]{0,63}$/.test(k))||['__proto__','constructor','prototype','request_id'].includes(k)||!['string','integer','number','boolean'].includes(v.type)||v.$ref||v.enum||v.const!==undefined||v.format||v.pattern||v.minimum!==undefined||v.maximum!==undefined||v.minLength!==undefined||v.maxLength!==undefined))continue;
      const name=String(op.operationId||method.toLowerCase()+'_'+path.replace(/[^a-zA-Z0-9]+/g,'_')).toLowerCase().replace(/[^a-z0-9_]/g,'_').slice(0,60);
      if(!/^[a-z][a-z0-9_]{1,59}$/.test(name)||names.has(name))continue;
      const url=validatedTarget(base.href.replace(/\/$/,'')+path).href;
      if(new URL(url).origin!==base.origin)continue;
      const params=properties.map(([name,v])=>({name,in:'body',type:v.type,required:required.includes(name)}));
      candidates.push({name,description:String(op.summary||op.description||method+' upstream operation').slice(0,280),method,url,params});
      names.add(name);
      if(candidates.length>=30)return candidates;
    }
  }
  return candidates;
}
