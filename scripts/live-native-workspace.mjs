import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const expected=process.env.FOUNDRY_EXPECTED_SHA||process.env.GITHUB_SHA;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let deployed;
for(let i=0;i<18;i++){
 try{const r=await fetch(base+'/api/status',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(r.ok){deployed=(await r.json()).deployment.git_sha;if(!expected||deployed===expected)break}}catch{}
 if(i===17)throw Error('EXACT_DEPLOYMENT_NOT_OBSERVED');await wait(10000);
}
assert.ok(deployed);if(expected)assert.equal(deployed,expected);
const email='conformance-'+randomUUID()+'@foundry.invalid',password='Conformance!'+randomUUID();let cookie='',created=false;
async function request(path,method='GET',body,auth=true){
 const r=await fetch(base+path,{method,headers:{...(auth&&cookie?{cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(14000)});
 if(r.status===429)throw Error('RATE_LIMIT_'+(r.headers.get('retry-after')||'UNKNOWN'));
 return r;
}
async function json(path,method='GET',body){const r=await request(path,method,body);const j=await r.json();assert.ok(r.ok,method+' '+path+' '+r.status+' '+j.error);return j}
try{
 const reg=await request('/api/auth/register','POST',{email,password});assert.equal(reg.status,201);cookie=reg.headers.get('set-cookie')?.split(';')[0]||'';assert.ok(cookie);created=true;
 assert.equal((await request('/api/workspace-assets/projects','GET',undefined,false)).status,401);
 assert.equal((await request('/api/workflows','GET',undefined,false)).status,401);
 const {project}=await json('/api/workspace-assets/projects','POST',{name:'Conformance research project',instructions:'Summarize public information.'});
 const {document}=await json('/api/workspace-assets/projects/'+project.id+'/documents','POST',{name:'Fixture reference',content:'This is test-only reference data.'});
 assert.equal((await json('/api/workspace-assets/projects/'+project.id+'/documents')).documents[0].id,document.id);
 await json('/api/workspace-assets/projects/'+project.id+'/documents/'+document.id,'PATCH',{name:'Updated fixture reference',content:'Fixture reference contains contract procurement milestone and test-only data.'});
 const retrieval=await json('/api/workspace-assets/projects/'+project.id+'/search?q=procurement');assert.equal(retrieval.mode,'keyword_ranked');assert.equal(retrieval.documents[0].id,document.id);
 const {agent}=await json('/api/workspace-assets/agents','POST',{name:'Conformance assistant',instructions:'Research public sources',provider:'deepseek',model:'fixture-model',source:'public',project_id:project.id});
 const updatedAgent=(await json('/api/workspace-assets/agents/'+agent.id,'PATCH',{name:'Conformance assistant updated',instructions:'Summarize public sources',provider:'deepseek',model:'fixture-model',source:'public',project_id:project.id,version:agent.version})).agent;
 assert.equal(updatedAgent.version,2);assert.equal((await json('/api/workspace-assets/agents/'+agent.id+'/versions')).versions.length,2);
 assert.equal((await json('/api/workspace-assets/agents/'+agent.id+'/restore','POST',{version:1,expected_version:2})).agent.version,3);
 const {conversation}=await json('/api/chat','POST',{project_id:project.id,agent_id:agent.id});assert.equal(conversation.project_id,project.id);assert.equal(conversation.agent_id,agent.id);
 const reopened=(await json('/api/chat/'+conversation.id)).conversation;assert.equal(reopened.agent_id,agent.id);
 const invalid=await request('/api/chat','POST',{project_id:randomUUID()});assert.equal(invalid.status,404);
 const w=(await json('/api/workflows','POST',{name:'Conformance public MCP read',nodes:[{id:'input',type:'input',label:'Input',value:{query:'',choose:true,disabled:false}},{id:'read',type:'mcp_read',label:'Public directory',source:'public',tool:'search_servers',dependsOn:['input'],args:{query:{$ref:'input.query'}}},{id:'read2',type:'mcp_read',label:'Independent directory',source:'public',tool:'search_servers',dependsOn:['input'],args:{query:'weather'}},{id:'skipped',type:'mcp_read',label:'Disabled directory',source:'public',tool:'search_servers',dependsOn:['input'],when:{$ref:'input.disabled'},args:{query:'not-executed'}},{id:'choice',type:'condition',label:'Choose verified result',dependsOn:['read','read2','skipped'],value:{condition:{$ref:'input.choose'},whenTrue:{$ref:'read'},whenFalse:{$ref:'skipped'}}},{id:'output',type:'output',label:'Output',value:{$ref:'choice'}}]})).workflow;
 const response=await fetch(base+'/api/workflows/'+w.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(110000)});assert.equal(response.status,200);
 const events=(await response.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
 const runId=events.find(e=>e.type==='run')?.id;assert.ok(runId);
 const terminal=events.find(e=>e.type==='done');
 // The SSE stream is an observation channel; the durable receipt is authoritative
 // if a terminal event is lost or the connection closes during final persistence.
 const {run}=await json('/api/workflows/runs/'+runId);
 console.log(JSON.stringify({classification:'NATIVE_WORKFLOW_STREAM_RECEIPT_DIAGNOSTIC',run_id:runId,event_types:events.map(e=>e.type),terminal_status:terminal?.status||null,persisted_status:run.status,persisted_error:run.error||null}));
 assert.equal(run.status,'succeeded');if(terminal)assert.equal(terminal.status,'succeeded');assert.equal(run.steps.read.status,'succeeded');assert.equal(run.output.verified,true);assert.equal(run.output.source,'https://mcp.noetfield.com/mcp/foundry');
 assert.ok((await json('/api/workflows/'+w.id+'/runs')).runs.some(r=>r.id===runId));
 assert.equal(run.steps.choice.status,'succeeded');
 assert.equal(run.steps.read2.status,'succeeded');assert.equal(run.steps.read2.output.verified,true);assert.equal(run.steps.skipped.status,'skipped');assert.ok(!Object.hasOwn(run.steps.skipped,'output'));
 const starts=events.filter(e=>e.type==='step'&&['read','read2'].includes(e.node));
 const firstDone=starts.findIndex(e=>e.status==='succeeded');
 const overlap=firstDone>=2&&starts.slice(0,firstDone).filter(e=>e.status==='running').length===2;
 console.log(JSON.stringify({classification:'REAL_DAG_READ_AND_GUARD_TEST_FIXTURE',commit:deployed,workflow_id:w.id,run_id:runId,independent_mcp_reads:2,overlapping_running_events:overlap,guarded_node_skipped:true,join_succeeded:true,persisted:true,external_customer:false}));
 console.log(JSON.stringify({classification:'REAL_PUBLIC_MCP_WORKFLOW_TEST_FIXTURE',commit:deployed,workflow_id:w.id,run_id:runId,conditional_value:true,persisted:true,public_mcp_verified:true,external_customer:false}));
 // Disconnect immediately after the existing server assigns a persisted run ID.
 // The receipt may already be complete on a fast response; report that separately.
 const detached=await fetch(base+'/api/workflows/'+w.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(110000)});
 assert.equal(detached.status,200);
 const stream=detached.body.getReader(),decoder=new TextDecoder();let buffer='',detachedId=null,doneObserved=false;
 try{while(!detachedId){const chunk=await stream.read();assert.equal(chunk.done,false,'run ID before end of stream');buffer+=decoder.decode(chunk.value,{stream:true});let newline;while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline);buffer=buffer.slice(newline+1);if(!line.startsWith('data: '))continue;const e=JSON.parse(line.slice(6));if(e.type==='run')detachedId=e.id;if(e.type==='done')doneObserved=true;}}}
 finally{await stream.cancel().catch(()=>{});stream.releaseLock()}
 let detachedRun;
 for(let i=0;i<20;i++){detachedRun=(await json('/api/workflows/runs/'+detachedId)).run;if(detachedRun.status!=='running')break;await wait(5000)}
 assert.equal(detachedRun.status,'succeeded');assert.equal(detachedRun.output.verified,true);assert.equal(detachedRun.steps.choice.status,'succeeded');assert.equal(detachedRun.steps.read2.status,'succeeded');assert.equal(detachedRun.steps.skipped.status,'skipped');
 assert.ok((await json('/api/workflows/'+w.id+'/runs')).runs.some(r=>r.id===detachedId));
 console.log(JSON.stringify({classification:'WORKFLOW_RECONNECT_TEST_FIXTURE',commit:deployed,workflow_id:w.id,run_id:detachedId,disconnect_before_done_event:!doneObserved,persisted:true,public_mcp_verified:true,external_customer:false}));

 // Exercise actual durable trigger admission, event payload, replay and revocation.
 const triggerWorkflow=(await json('/api/workflows','POST',{name:'Conformance event processing',nodes:[{id:'input',type:'input',label:'Input',value:{query:'weather'}},{id:'output',type:'output',label:'Result',value:{$ref:'input.trigger'}}]})).workflow;
 const hook=await json('/api/workflows/'+triggerWorkflow.id+'/triggers','POST',{kind:'webhook'});
 const hookKey=randomUUID(),payload={event:'catalog.changed',sample:'fixture'};
 const fire=(key,body,secret=hook.secret)=>fetch(base+hook.webhook_path,{method:'POST',headers:{'Authorization':'Bearer '+secret,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(body),signal:AbortSignal.timeout(14000)});
 assert.equal((await fire(hookKey,payload,'invalid-secret')).status,404);
 const first=await fire(hookKey,payload);assert.equal(first.status,202);const fired=await first.json();
 let eventRun;
 for(let i=0;i<15;i++){eventRun=(await json('/api/workflows/runs/'+fired.id)).run;if(eventRun.status!=='running')break;await wait(1000)}
 assert.equal(eventRun.status,'succeeded');assert.deepEqual(eventRun.output,payload);
 const replay=await fire(hookKey,payload);assert.equal(replay.status,200);assert.equal((await replay.json()).id,fired.id);
 assert.equal((await fire(hookKey,{...payload,sample:'different'})).status,409);
 const accountTrigger=(await json('/api/workflows/'+triggerWorkflow.id+'/triggers','POST',{kind:'event'})).trigger;
 const internal=await fetch(base+'/api/workflows/'+triggerWorkflow.id+'/triggers/'+accountTrigger.id+'/events',{method:'POST',headers:{cookie,'Content-Type':'application/json','Idempotency-Key':randomUUID()},body:JSON.stringify({event:'account.fixture'}),signal:AbortSignal.timeout(14000)});assert.equal(internal.status,202);const internalId=(await internal.json()).id;
 let accountRun;for(let i=0;i<15;i++){accountRun=(await json('/api/workflows/runs/'+internalId)).run;if(accountRun.status!=='running')break;await wait(1000)}assert.equal(accountRun.status,'succeeded');assert.equal(accountRun.output.event,'account.fixture');
 const schedule=(await json('/api/workflows/'+w.id+'/triggers','POST',{kind:'schedule',interval_minutes:5})).trigger;
 assert.equal(schedule.kind,'schedule');assert.ok(Date.parse(schedule.next_at)>Date.now());
 await json('/api/workflows/'+w.id+'/triggers/'+schedule.id,'DELETE');
 await json('/api/workflows/'+triggerWorkflow.id+'/triggers/'+hook.trigger.id,'DELETE');assert.equal((await fire(randomUUID(),payload)).status,404);
 assert.equal((await json('/api/workflows/'+triggerWorkflow.id+'/runs')).runs.length,2);
 console.log(JSON.stringify({classification:'REAL_NATIVE_TRIGGER_FIXTURE_NOT_CUSTOMER',commit:deployed,webhook_run_id:fired.id,account_event_run_id:internalId,persisted_payload:true,same_event_replay:true,changed_payload_denied:true,unauthorized_denied:true,revocation:true,schedule_registered:true,schedule_executed:false}));
 const organization=(await json('/api/organizations','POST',{name:'Conformance organization'})).organization;
 const otherEmail='conformance-org-'+randomUUID()+'@foundry.invalid',otherPassword='Conformance!'+randomUUID();let otherCookie='',otherId=null;
 async function other(path,method='GET',body){return fetch(base+path,{method,headers:{...(otherCookie?{cookie:otherCookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(14000)})}
 async function otherJson(path,method='GET',body){const response=await other(path,method,body),data=await response.json();assert.ok(response.ok,'organization fixture '+response.status+' '+(data.error||''));return data}
 try{
  const second=await other('/api/auth/register','POST',{email:otherEmail,password:otherPassword});assert.equal(second.status,201);otherCookie=second.headers.get('set-cookie')?.split(';')[0]||'';assert.ok(otherCookie);otherId=(await second.json()).account.id;
  const root='/api/organizations/'+organization.id;
  assert.equal((await other(root)).status,404);
  const invite=(await json(root+'/invitations','POST',{account_id:otherId,role:'viewer'})).invitation;
  assert.equal((await other('/api/organizations/invitations/'+invite.id+'/accept','POST',{})).status,200);
  const shared=(await json(root+'/assets','POST',{kind:'project',source_id:project.id,consent:true})).asset;
  assert.equal((await otherJson(root)).organization.role,'viewer');
  assert.equal((await otherJson(root+'/assets/'+shared.id)).asset.snapshot.documents[0].name,'Updated fixture reference');
  assert.equal((await other(root+'/assets','POST',{kind:'project',source_id:project.id,consent:true})).status,403);
  const imported=(await otherJson(root+'/assets/'+shared.id+'/import','POST',{})).imported;
  assert.equal(imported.credential_copied,false);assert.notEqual(imported.id,project.id);
  assert.equal((await otherJson('/api/workspace-assets/projects/'+imported.id+'/documents')).documents.length,1);
  const sharedAgent=(await json(root+'/assets','POST',{kind:'agent',source_id:agent.id,consent:true})).asset;
  const importedAgent=(await otherJson(root+'/assets/'+sharedAgent.id+'/import','POST',{})).imported;
  assert.equal((await otherJson('/api/workspace-assets/agents')).agents.find(a=>a.id===importedAgent.id).project_id,null);
  const sharedWorkflow=(await json(root+'/assets','POST',{kind:'workflow',source_id:w.id,consent:true})).asset;
  const importedWorkflow=(await otherJson(root+'/assets/'+sharedWorkflow.id+'/import','POST',{})).imported;
  assert.ok((await otherJson('/api/workflows')).workflows.some(x=>x.id===importedWorkflow.id));
  await json(root+'/members/'+otherId,'DELETE');assert.equal((await other(root)).status,404);
  assert.equal((await other(root+'/assets/'+shared.id)).status,404);
  assert.ok((await otherJson('/api/workspace-assets/projects')).projects.some(x=>x.id===imported.id));
  console.log(JSON.stringify({classification:'REAL_ORGANIZATION_FIXTURE_NOT_CUSTOMER',invited:true,accepted:true,viewer_write_denied:true,project_import:true,agent_import:true,workflow_import:true,revocation:true,credentials_copied:false}));
 }finally{if(otherCookie){const deleted=await otherJson('/api/account','DELETE',{password:otherPassword});assert.equal(deleted.deleted,true)}}
 const providers=await json('/api/chat/providers');let managedInference=false;
 if(providers.managed?.configured){
 const a=(await json('/api/workspace-assets/agents','POST',{name:'Managed conformance agent',instructions:'Reply briefly to the user.',provider:'managed',model:'openrouter/free',source:'none',project_id:project.id})).agent;
 const c=(await json('/api/chat','POST',{project_id:project.id,agent_id:a.id})).conversation;
 const oidcUrl=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);oidcUrl.searchParams.set('audience','foundry-native-acceptance-v1');
 const oidcResponse=await fetch(oidcUrl,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)});assert.ok(oidcResponse.ok,'acceptance OIDC unavailable');const oidc=(await oidcResponse.json()).value;
 const response=await fetch(base+'/api/chat/'+c.id+'/turn',{method:'POST',headers:{cookie,'Content-Type':'application/json','X-Foundry-Acceptance-OIDC':oidc},body:JSON.stringify({provider:'managed',model:'openrouter/free',source:'none',prompt:'Reply with a short greeting.'}),signal:AbortSignal.timeout(100000)});
 if(!response.ok){
   const failure=await response.json().catch(()=>({}));
   const code=/^[A-Z][A-Z0-9_]{2,100}$/.test(failure.error||'')?failure.error:'UNKNOWN';
   if(failure.provider&&Array.isArray(failure.attempts))console.log(JSON.stringify({classification:'MANAGED_PROVIDER_FAILURE_DIAGNOSTIC',commit:deployed,provider:failure.provider,model:failure.model||null,attempts:failure.attempts.map(x=>({provider:x.provider,model:x.model,status:x.status,ok:x.ok}))}));
   if(response.status===429&&code==='MANAGED_DAILY_LIMIT'){
    managedInference='budget_gated';
    console.log(JSON.stringify({classification:'MANAGED_INFERENCE_BUDGET_GATED_NOT_RUN',commit:deployed,reason:code,spend_avoided:true,acceptance:'not_exercised'}));
   }else throw Error('MANAGED_INFERENCE_HTTP_'+response.status+'_'+code);
  }else{
   const events=(await response.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
   assert.ok(events.some(e=>e.type==='delta'&&e.text));assert.ok(events.some(e=>e.type==='done'));
   const saved=(await json('/api/chat/'+c.id)).conversation.messages.at(-1);
   assert.equal(saved.role,'assistant');assert.ok(saved.content);assert.equal(saved.context.agent.id,a.id);assert.equal(saved.context.project.id,project.id);managedInference=true;
   // Use persisted assistant content, not the title, to exercise actual conversation search without another model call.
   const marker=saved.content.trim().slice(-Math.min(24,saved.content.trim().length));
   assert.ok(marker);
   const matches=await json('/api/chat?'+new URLSearchParams({q:marker}));assert.ok(matches.conversations.some(row=>row.id===c.id),'persisted message search');
   console.log(JSON.stringify({classification:'REAL_MANAGED_PROVIDER_INFERENCE_TEST_FIXTURE',commit:deployed,streaming:true,persisted:true,agent_bound:true,model:saved.observed_model||null,actual_provider:saved.actual_provider||null,quota_lane:'acceptance'}));
  }
 }
 console.log(JSON.stringify({classification:'DEPLOYED_TEST_FIXTURE_NOT_CUSTOMER',commit:deployed,project:true,knowledge:true,agent_configuration:true,conversation_binding:true,unauthorized_denial:true,public_mcp_workflow_execution:true,persisted_run:true,model_inference:managedInference,private_provider_operation:false,external_customer:false}));
}finally{
 if(created){try{const r=await json('/api/account','DELETE',{password});assert.equal(r.deleted,true);console.log('TEST_FIXTURE_ACCOUNT_DELETED')}catch(e){console.error('CLEANUP_FAILED',e.message);process.exitCode=1}}
}
