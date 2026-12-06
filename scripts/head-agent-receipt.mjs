import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export function summarize(state,spawned,revisions){
 assert.equal(state.scope,'MODEL_ONLY');assert.equal(state.operational_acceptance,false);assert.equal(state.sessions.length,3);
 assert.equal(new Set(spawned.map(s=>s.session_id)).size,3);assert.equal(new Set(spawned.map(s=>s.agent_id)).size,3);
 const rows=[];
 for(const s of state.sessions){
   const initial=spawned.find(x=>x.session_id===s.id),follow=revisions.find(x=>x.session_id===s.id);
   assert.ok(initial&&follow);assert.equal(initial.agent_id,s.agent_id);assert.equal(follow.agent_id,s.agent_id);
   const turns=[0,1].map(revision=>{
     const t=s.turns.find(x=>x.revision===revision);
     assert.ok(t&&t.job_id===(revision===0?initial.job_id:follow.job_id));
     assert.equal(t.task.agent_id,s.agent_id);
     assert.ok(['NEEDS_REVIEW','VERIFIED'].includes(t.task.status));
     assert.ok(typeof t.task.output==='string'&&t.task.output.length>0);
     const hash=createHash('sha256').update(t.task.output).digest('hex');
     const run=t.attempts.find(r=>r.status==='OUTPUT_GENERATED'&&r.output_hash===hash);
     assert.ok(run&&run.provider&&run.model&&run.id);
     const start=Date.parse(run.started_at),end=Date.parse(run.finished_at);
     assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&end>=start);
     return {revision,job_id:t.job_id,fabric_run_id:run.id,provider:run.provider,model:run.model,started_at:run.started_at,finished_at:run.finished_at,output_sha256:hash};
   });
   assert.notEqual(turns[0].job_id,turns[1].job_id);
   rows.push({session_id:s.id,agent_id:s.agent_id,turns});
 }
 assert.equal(new Set(rows.flatMap(s=>s.turns.map(t=>t.job_id))).size,6);
 assert.equal(new Set(rows.flatMap(s=>s.turns.map(t=>t.fabric_run_id))).size,6);
 const initial=rows.map(s=>s.turns[0]);
 const overlap=Math.min(...initial.map(t=>Date.parse(t.finished_at)))-Math.max(...initial.map(t=>Date.parse(t.started_at)));
 return {sessions:rows,all_three_overlap:overlap>0,common_overlap_ms:Math.max(0,overlap),distinct_jobs:6,distinct_fabric_runs:6,same_session_followups:3};
}
