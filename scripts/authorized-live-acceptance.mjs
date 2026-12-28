import {pathToFileURL} from 'node:url';
const sha=/^[a-f0-9]{40}$/;
// Never call the live service for source events or mismatched owner-selected revisions.
export async function qualifyExistingRelease({event,ref,confirmed,expected,current,fetcher=fetch}={}){
 if(event!=='workflow_dispatch'||ref!=='refs/heads/main'||confirmed!==true||!sha.test(expected??'')||!sha.test(current??'')||current!==expected)throw Error('FOUNDRY_LIVE_ACCEPTANCE_REQUIRES_EXACT_OWNER_REQUEST');
 const read=async path=>{
  const response=await fetcher('https://mcp.noetfield.com'+path,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json','Cache-Control':'no-cache'}});
  if(response.status!==200)throw Error('FOUNDRY_EXISTING_RELEASE_UNAVAILABLE');
  return response.json();
 };
 const status=await read('/api/status');
 if(status?.deployment?.git_sha!==expected)throw Error('FOUNDRY_EXISTING_RELEASE_SHA_MISMATCH');
 const health=await read('/healthz');
 if(health?.ok!==true)throw Error('FOUNDRY_EXISTING_RELEASE_UNHEALTHY');
 return {state:'EXISTING_CANONICAL_RELEASE_READBACK',source_sha:expected,provider_execution_authorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await qualifyExistingRelease({event:process.env.GITHUB_EVENT_NAME,ref:process.env.GITHUB_REF,confirmed:process.env.FOUNDRY_CONFIRM_EXISTING_ACCEPTANCE==='true',expected:process.env.FOUNDRY_EXPECTED_DEPLOY_SHA,current:process.env.FOUNDRY_CURRENT_SOURCE_SHA})))}
 catch{console.error('Existing release acceptance not authorized or readback failed; no live tests.');process.exitCode=1;}
}
