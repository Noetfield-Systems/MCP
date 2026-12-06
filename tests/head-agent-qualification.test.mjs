import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {summarize} from '../scripts/head-agent-receipt.mjs';
function fixture(){
 const output='model response',hash=createHash('sha256').update(output).digest('hex');
 const sessions=[0,1,2].map(i=>({id:'s'+i,agent_id:'a'+i,turns:[0,1].map(rev=>({revision:rev,job_id:'j'+i+rev,task:{agent_id:'a'+i,status:'NEEDS_REVIEW',output},attempts:[{id:'r'+i+rev,status:'OUTPUT_GENERATED',provider:'fixture',model:'test',output_hash:hash,started_at:new Date(1000+i*100+rev*3000).toISOString(),finished_at:new Date(3000+i*100+rev*3000).toISOString()}]}))}));
 return [{scope:'MODEL_ONLY',operational_acceptance:false,sessions},sessions.map(s=>({session_id:s.id,agent_id:s.agent_id,job_id:s.turns[0].job_id})),sessions.map(s=>({session_id:s.id,agent_id:s.agent_id,job_id:s.turns[1].job_id}))];
}
test('receipt requires distinct real-shaped jobs, run ids, output hashes, and same session',()=>{const f=fixture();const result=summarize(...f);assert.equal(result.distinct_jobs,6);assert.equal(result.same_session_followups,3);assert.equal(result.common_overlap_ms,1800);f[0].sessions[1].turns[1].attempts[0].output_hash='bad';assert.throws(()=>summarize(...f));});
test('nonoverlapping results do not qualify as parallel',()=>{const f=fixture();f[0].sessions[2].turns[0].attempts[0].started_at=new Date(4000).toISOString();f[0].sessions[2].turns[0].attempts[0].finished_at=new Date(5000).toISOString();assert.equal(summarize(...f).all_three_overlap,false);});
