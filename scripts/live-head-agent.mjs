import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {summarize} from './head-agent-receipt.mjs';

const endpoint='https://mcp.noetfield.com/mcp/foundry';
const token=process.env.HEAD_AGENT_FOUNDRY_KEY;
const runId=process.env.HEAD_AGENT_RUN_ID||randomUUID();
if(!/^[-A-Za-z0-9_]{12,60}$/.test(runId))throw Error('Invalid run ID');
if(!token?.startsWith('fdy_')||process.env.HEAD_AGENT_LIVE_REHEARSAL!=='YES')throw Error('Scoped credential and explicit live rehearsal flag required');
const roles=['analyst-a','analyst-b','analyst-c'];
const client=new Client({name:'noetfield-head-rehearsal',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let stage='initialize',mid,identity;
const history=[];
function note(name,result){history.push({name,timestamp:new Date().toISOString(),result});}
async function call(name,args={}){
 const out=await client.callTool({name,arguments:args});
 if(out.isError)throw Error(name+'_REJECTED');
 return out.structuredContent||JSON.parse(out.content[0].text);
}
async function waitRevision(revision){
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){
   const state=await call('mission_status',{mission_id:mid});
   if(state.sessions.length===3){
     const turns=state.sessions.map(s=>s.turns.find(t=>t.revision===revision));
     if(turns.some(t=>['FAILED','RECOVERY_NEEDED','QUOTA_DEFERRED'].includes(t?.task?.status)))throw Error('NATIVE_RUN_NOT_COMPLETED');
     if(turns.every(t=>['NEEDS_REVIEW','VERIFIED'].includes(t?.task?.status)))return state;
   }
   await sleep(2000);
 }
 throw Error('NATIVE_RUN_TIMEOUT');
}
try{
 await client.connect(new StreamableHTTPClientTransport(new URL(endpoint),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
 stage='discovery';
 const names=(await client.listTools()).tools.map(t=>t.name);
 for(const name of ['get_authenticated_identity','head_agent_connection_status','mission_start','agent_spawn','agent_message','mission_status'])assert.ok(names.includes(name),'Required tool not discovered: '+name);
 for(const name of ['gate_approve','approve_gate','agent_reconcile','head_transfer','mission_complete'])assert.ok(!names.includes(name),'Unexpected authority: '+name);
 identity=await call('get_authenticated_identity');
 assert.ok(identity.scopes?.includes('head-agent:rehearsal'));
 const status=await call('head_agent_connection_status');assert.equal(status.owner,identity.account_id);assert.equal(status.scope,'REHEARSAL_MODEL_ONLY');assert.equal(status.authenticated,true);
 note('discovery',{tools:names.filter(n=>['head_agent_connection_status','mission_start','agent_spawn','agent_message','mission_status'].includes(n)),owner:identity.account_id,scope:status.scope,forbidden_tools_absent:true});
 stage='mission_start';
 const mission=await call('mission_start',{objective:'Bounded model-only head-agent qualification. Analyze a synthetic arithmetic example; no external effects.',criteria:['Distinct native jobs','Overlapping execution','Same-session follow-up'],request_id:runId+'-start'});mid=mission.mission_id;note('mission_start',{mission_id:mid});
 stage='spawn';
 const spawned=await Promise.all(roles.map((role,i)=>call('agent_spawn',{mission_id:mid,role,task:'Explain your assigned synthetic arithmetic check '+(i+2)+' plus '+(i+3)+'. Provide concise analysis.',request_id:runId+'-spawn-'+i})));
 note('spawn',spawned.map(({session_id,agent_id,job_id,state})=>({session_id,agent_id,job_id,state})));
 stage='first_results';await waitRevision(0);
 stage='follow_up';
 const revisions=await Promise.all(spawned.map((s,i)=>call('agent_message',{mission_id:mid,session_id:s.session_id,message:'Recheck your own previous arithmetic and explain any correction.',request_id:runId+'-follow-'+i})));
 note('follow_up',revisions.map(({session_id,agent_id,job_id,revision,state})=>({session_id,agent_id,job_id,revision,state})));
 stage='qualification';
 const state=await waitRevision(1);
 const evidence=summarize(state,spawned,revisions);
 const receipt={classification:'LIVE_FABRIC_MODEL_REHEARSAL_NOT_OPERATIONAL',result:evidence.all_three_overlap?'PASS':'FAIL_PARALLEL_OVERLAP',run_id:runId,endpoint,mission_id:mid,history,evidence,autonomous_continuation:false,provider_session_ids_verified:false,independent_verification:false,operational_acceptance:false};
 await writeFile('head-agent-live-'+runId+'.json',JSON.stringify(receipt,null,2),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify(receipt));
 if(!evidence.all_three_overlap)process.exitCode=1;
}catch(e){
 console.log(JSON.stringify({classification:'LIVE_REHEARSAL_INCOMPLETE',result:'FAIL',run_id:runId,stage,mission_id:mid??null,history,reason:e.name,operational_acceptance:false}));
 process.exitCode=1;
}finally{await client.close().catch(()=>{});}
