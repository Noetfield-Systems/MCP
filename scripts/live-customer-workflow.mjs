import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base='https://mcp.noetfield.com',wait=ms=>new Promise(r=>setTimeout(r,ms));
let cookie='',created=false;
const password='Conformance!'+randomUUID();
async function request(path,method='GET',body,timeout=15000){
 return fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(timeout)});
}
async function json(path,method='GET',body,timeout=15000){const response=await request(path,method,body,timeout),data=await response.json();assert.ok(response.ok,path+' '+response.status+' '+(data.error||''));return data}
try{
 let deployment;
 for(let i=0;i<24;i++){try{deployment=(await json('/api/status')).deployment.git_sha;if(!process.env.GITHUB_SHA||deployment===process.env.GITHUB_SHA)break}catch{}await wait(5000)}
 assert.equal(deployment,process.env.GITHUB_SHA||deployment);
 const r=await request('/api/auth/register','POST',{email:'customer-journey-'+randomUUID()+'@foundry.invalid',password});
 assert.equal(r.status,201);cookie=r.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);created=true;
 const {conversation}=await json('/api/chat','POST',{});
 // This intentionally uses the ordinary customer allowance, not the OIDC
 // acceptance lane. Exactly one chat request, and one workflow-generation turn.
 const chat=await request('/api/chat/'+conversation.id+'/turn','POST',{provider:'managed',model:'openrouter/free',source:'none',prompt:'In one short sentence, explain why an agency should inventory app dependencies before migration.'},100000);
 if(!chat.ok){const j=await chat.json();throw Error('CUSTOMER_CHAT_'+chat.status+'_'+j.error)}
 const events=(await chat.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));assert.ok(events.some(e=>e.type==='delta'&&e.text));assert.ok(events.some(e=>e.type==='done'));
 const saved=(await json('/api/chat/'+conversation.id)).conversation.messages.at(-1);assert.ok(saved.content);assert.ok(['cloudflare','deepseek','openrouter'].includes(saved.actual_provider));
 console.log(JSON.stringify({classification:'ORDINARY_CUSTOMER_ALLOWANCE_TEST_FIXTURE',commit:deployment,provider:saved.actual_provider,model:saved.observed_model,persisted:true,acceptance_oidc_header:false,external_customer:false}));
 const draft=await json('/api/workflows/generate','POST',{provider:'managed',model:'openrouter/free',source:'public',prompt:'Create a three-node read-only workflow. Input value is {"query":"commerce"}. Next node uses discovered search_servers from source public with args {"query":{"$ref":"input.query"}}. Last output returns the entire read result. Use node IDs input, read, output. Return only valid JSON, no prose.'},80000);
 assert.equal(draft.generated,true);assert.equal(draft.executed,false);assert.ok(draft.workflow.nodes.some(n=>n.type==='mcp_read'&&n.tool==='search_servers'));
 const w=(await json('/api/workflows','POST',draft.workflow)).workflow;
 const run=await request('/api/workflows/'+w.id+'/runs','POST',{},110000);assert.equal(run.status,200);
 const runEvents=(await run.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));const id=runEvents.find(e=>e.type==='run')?.id;assert.ok(id);assert.equal(runEvents.find(e=>e.type==='done')?.status,'succeeded');
 const receipt=(await json('/api/workflows/runs/'+id)).run;assert.equal(receipt.status,'succeeded');assert.ok(Object.values(receipt.steps).some(s=>s.output?.verified===true&&s.output.source==='https://mcp.noetfield.com/mcp/foundry'));
 console.log(JSON.stringify({classification:'REAL_NATURAL_LANGUAGE_WORKFLOW_CUSTOMER_LANE_FIXTURE',commit:deployment,workflow_id:w.id,run_id:id,generated_by_managed_model:true,persisted:true,real_mcp_read:true,external_customer:false}));
}finally{if(created){const deleted=await json('/api/account','DELETE',{password});assert.equal(deleted.deleted,true);console.log('CUSTOMER_FIXTURE_DELETED')}}
