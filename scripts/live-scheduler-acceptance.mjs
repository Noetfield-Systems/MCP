import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const expected=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.GITHUB_SHA;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const email='conformance-scheduler-'+randomUUID()+'@foundry.invalid';
const password='Conformance!'+randomUUID();
let cookie='',created=false,workflowId=null,triggerId=null,runId=null;

async function request(path,method='GET',body){
 const response=await fetch(base+path,{
  method,
  headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
  cache:'no-store',
  signal:AbortSignal.timeout(15000)
 });
 return response;
}
async function json(path,method='GET',body){
 const response=await request(path,method,body);
 const payload=await response.json().catch(()=>({}));
 assert.ok(response.ok,method+' '+path+' '+response.status+' '+(payload.error||''));
 return payload;
}

try{
 let deployed=null;
 for(let attempt=0;attempt<18;attempt++){
  const response=await fetch(base+'/api/status',{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(response.ok)deployed=(await response.json()).deployment?.git_sha||null;
  if(deployed&&(!expected||deployed===expected))break;
  await wait(10000);
 }
 assert.ok(deployed,'production deployment SHA unavailable');
 if(expected)assert.equal(deployed,expected,'production source SHA mismatch');

 const registration=await request('/api/auth/register','POST',{email,password});
 assert.equal(registration.status,201);
 cookie=registration.headers.get('set-cookie')?.split(';')[0]||'';
 assert.ok(cookie,'conformance account session missing');created=true;

 const definition={name:'Production scheduler acceptance',nodes:[
  {id:'input',type:'input',label:'Synthetic trigger input',value:{probe:'scheduler-live-acceptance',source_sha:deployed}},
  {id:'output',type:'output',label:'Persist scheduler receipt',value:{$ref:'input'}}
 ]};
 const workflow=(await json('/api/workflows','POST',definition)).workflow;
 workflowId=workflow.id;
 const trigger=(await json('/api/workflows/'+workflowId+'/triggers','POST',{kind:'schedule',interval_minutes:5})).trigger;
 triggerId=trigger.id;
 assert.equal(trigger.kind,'schedule');
 const dueAt=Date.parse(trigger.next_at);
 assert.ok(Number.isFinite(dueAt)&&dueAt>Date.now(),'schedule due time invalid');

 const deadline=Date.now()+390000;
 let observed=null;
 while(Date.now()<deadline){
  const {runs}=await json('/api/workflows/'+workflowId+'/runs');
  observed=runs.find(run=>run.trigger_id===triggerId)||null;
  if(observed&&observed.status!=='running')break;
  await wait(5000);
 }
 assert.ok(observed,'production scheduler did not create a run before deadline');
 runId=observed.id;
 assert.equal(observed.status,'succeeded','scheduled workflow did not succeed');
 const {run}=await json('/api/workflows/runs/'+runId);
 assert.equal(run.status,'succeeded');
 assert.equal(run.trigger_id,triggerId);
 assert.deepEqual(run.output,{probe:'scheduler-live-acceptance',source_sha:deployed});
 assert.ok(Date.parse(run.started_at)>=dueAt-15000,'scheduled run started before its due time');
 console.log(JSON.stringify({
  classification:'LIVE_PRODUCTION_SCHEDULER_EXECUTION_TEST_FIXTURE_NOT_CUSTOMER',
  deployed_sha:deployed,workflow_id:workflowId,trigger_id:triggerId,run_id:runId,
  interval_minutes:5,due_at:trigger.next_at,run_status:run.status,
  persisted_output_verified:true,external_provider_calls:0,customer_data_touched:false
 }));
}finally{
 if(triggerId&&workflowId){
  await json('/api/workflows/'+workflowId+'/triggers/'+triggerId,'DELETE').catch(error=>console.error('SCHEDULE_CLEANUP_FAILED',error.message));
 }
 if(created){
  try{const result=await json('/api/account','DELETE',{password});assert.equal(result.deleted,true);console.log('SCHEDULER_FIXTURE_ACCOUNT_DELETED')}
  catch(error){console.error('FIXTURE_ACCOUNT_CLEANUP_FAILED',error.message);process.exitCode=1}
 }
}
