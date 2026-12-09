// Server-side SDK for an existing Foundry workflow webhook. Never ship secret to a browser.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function workflowClient({triggerId,secret,request=fetch}={}){
 if(!UUID.test(triggerId||'')||typeof secret!=='string'||secret.length<40||secret.length>128)throw Error('INVALID_WORKFLOW_CREDENTIAL');
 const base='https://mcp.noetfield.com/api/workflows/hooks/'+triggerId;
 async function call(path,init){
  const response=await request(base+path,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+secret,Accept:'application/json',...init.headers}});
  const raw=await response.text();if(raw.length>100000)throw Error('WORKFLOW_RESPONSE_TOO_LARGE');
  let body;try{body=JSON.parse(raw)}catch{throw Error('WORKFLOW_RESPONSE_INVALID')}
  if(!response.ok){const error=Error(typeof body.error==='string'&&/^[A-Z_0-9]{3,100}$/.test(body.error)?body.error:'WORKFLOW_HTTP_'+response.status);error.status=response.status;throw error}
  return body;
 }
 return {
  async invoke(payload,eventId){
   if(typeof eventId!=='string'||!/^[A-Za-z0-9_-]{12,100}$/.test(eventId)||!payload||typeof payload!=='object'||Array.isArray(payload)||JSON.stringify(payload).length>12000)throw Error('INVALID_WORKFLOW_EVENT');
   const out=await call('',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':eventId},body:JSON.stringify(payload)});
   if(!UUID.test(out.id||'')||typeof out.status!=='string')throw Error('INVALID_WORKFLOW_RECEIPT');return out;
  },
  async receipt(runId){
   if(!UUID.test(runId||''))throw Error('INVALID_RUN_ID');
   const out=await call('/runs/'+runId,{method:'GET'});if(out.run?.id!==runId)throw Error('INVALID_WORKFLOW_RECEIPT');return out.run;
  }
 };
}
