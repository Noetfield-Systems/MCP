import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHeadAgentTools} from '../src/head-agent-tools.mjs';
const env={HEAD_AGENT_OWNER_ID:'owner',HEAD_AGENT_BRIDGE_KEY:'k'.repeat(40)};
const principal={id:'owner',scopes:['head-agent:rehearsal']};
function registry(){const tools=new Map();return {tools,registerTool:(name,config,fn)=>tools.set(name,{config,fn})}}
test('anonymous, legacy, builder-only and other-account keys cannot register native head tools',()=>{
 for(const p of [null,{id:'owner',scopes:null},{id:'owner',scopes:['builder:write']},{id:'other',scopes:['head-agent:rehearsal']}]){
   const r=registry();assert.deepEqual(registerHeadAgentTools(r,p,{env}),[]);assert.equal(r.tools.size,0);
 }
});
test('plugin principal has five bounded operations and cannot approve a gate or submit an effect',async()=>{
 const r=registry();const calls=[];
 registerHeadAgentTools(r,principal,{env,fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({mission_id:'ha_'+'a'.repeat(32),scope:'MODEL_ONLY'}))}});
 assert.equal(r.tools.size,5);
 for(const n of ['gate_approve','approve_gate','head_transfer','agent_reconcile','mission_complete'])assert.equal(r.tools.has(n),false);
 const spawn=r.tools.get('agent_spawn').fn;const args={mission_id:'ha_'+'a'.repeat(32),role:'analyst',task:'analyze example',request_id:'request-123456'};
 assert.equal((await spawn({...args,effect:'delete'})).isError,true);assert.equal(calls.length,0);
 const result=await spawn(args);assert.equal(result.structuredContent.scope,'MODEL_ONLY');assert.equal(calls.length,1);
 assert.equal(calls[0].url,'https://noetfield-agent-fabric-staging-staging.up.railway.app/api/head-agent/v1/missions/'+args.mission_id+'/agents');
 assert.equal(calls[0].options.headers['X-Head-Owner'],'owner');
 assert.equal(JSON.parse(calls[0].options.body).task,args.task);
});
test('upstream failure is not a successful tool receipt',async()=>{
 const r=registry();registerHeadAgentTools(r,principal,{env,fetchImpl:async()=>new Response('{}',{status:401})});
 assert.equal((await r.tools.get('head_agent_connection_status').fn({})).isError,true);
});
