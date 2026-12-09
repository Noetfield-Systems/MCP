import {resolveOpenapiInput,openapiPreview,openapiWriteCandidates} from './openapi.mjs';
import {validatedTarget,sha} from './security.mjs';
import {curateTools} from './verification-lab.mjs';

export const previewFingerprint=tools=>sha(JSON.stringify(tools));
const publicUrl=value=>{
 if(typeof value!=='string'||!value.trim()||value.length>1200)throw Error('PUBLIC_SOURCE_REQUIRED');
 const u=validatedTarget(value.trim());if(u.search||String(value).includes('#'))throw Error('SOURCE_URL_MUST_NOT_CONTAIN_SECRETS');return u;
};
// Use actual parsed documents only. A domain is probed at three common
// documentation locations; arbitrary web pages are not treated as API specs.
export async function planIntegration(input,{resolve=resolveOpenapiInput}={}){
 let source=input?.spec_url||'',document=input?.document??input?.document_text,base=publicUrl(input?.baseUrl);
 if(base.search)throw Error('INVALID_API_BASE');
 if(source&&document)throw Error('CHOOSE_SPEC_URL_OR_DOCUMENT');
 let result;
 if(source){
  const u=publicUrl(source);
  if(u.pathname==='/'){
   const candidates=['/openapi.json','/swagger.json','/v3/api-docs'].map(path=>new URL(path,u.origin).href);
   const attempts=await Promise.allSettled(candidates.map(spec_url=>resolve({spec_url})));
   const found=attempts.findIndex(x=>x.status==='fulfilled');
   if(found<0)throw Error('OPENAPI_NOT_FOUND_PROVIDE_EXACT_SPEC');
   source=candidates[found];result=attempts[found].value;
  }else{source=u.href;result=await resolve({spec_url:source})}
 }else result=await resolve({document});
 const preview=openapiPreview(result.document,base.href);
 if(preview.tools.some(t=>new URL(t.url).origin!==base.origin))throw Error('SOURCE_OPERATION_HOST_MISMATCH');
 const writes=openapiWriteCandidates(result.document,base.href);
 const schemes=result.document.components?.securitySchemes||result.document.securityDefinitions||{};
 return {schema:'foundry.integration-plan.v1',source:{spec_url:source||null,origin:result.origin,base_url:base.href},
  preview_sha256:previewFingerprint(preview.tools),tools:preview.tools,
  recommendations:curateTools(preview.tools),write_candidates:writes.map(t=>({name:t.name,method:t.method})),
  declared_authentication:Object.entries(schemes).slice(0,20).map(([name,s])=>({name:String(name).slice(0,100),type:String(s?.type||'unknown').slice(0,50),scheme:typeof s?.scheme==='string'?s.scheme.slice(0,50):null,in:typeof s?.in==='string'?s.in.slice(0,30):null})),
  next_steps:['select useful GET operations','create or reuse an owned draft','connect an existing credential if required','run actual source checks','review observed evidence','publish privately','invoke from a named MCP client'],
  evidence:{source_parsed:true,provider_authorized:false,execution_verified:false,published:false},note:'A parsed specification is not proof of upstream access. This guided path creates read-only tools; writes remain available through Studio with explicit policies and grants.'};
}
