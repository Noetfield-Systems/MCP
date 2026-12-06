import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const actions=Object.freeze({recheck:'Recompute the assigned synthetic arithmetic from first principles.',explain:'Explain the calculation and identify any uncertainty.',correct:'Check the previous answer for errors and correct any found.'});
export function decision(output){
 const text=String(output).trim();
 const choices=new Map();
 function add(worker,action){
  if(!['worker-a','worker-b'].includes(worker)||!Object.hasOwn(actions,action))return;
  choices.set(worker+':'+action,{worker,action});
 }
 // Accept a single explicit, allowlisted decision; prose is never dispatched.
 // Some native model responses surround their JSON with explanatory text.
 for(const match of text.matchAll(/\{[^{}]*\}/g)){
  try{const d=JSON.parse(match[0]);if(d&&Object.hasOwn(d,'worker')&&Object.hasOwn(d,'action'))add(d.worker,d.action);}catch{}
 }
 for(const match of text.matchAll(/\bDECISION\s*:\s*([AB])_(RECHECK|EXPLAIN|CORRECT)\b/gi))add('worker-'+match[1].toLowerCase(),match[2].toLowerCase());
 const single=text.replace(/^[\s`*]+|[\s`*]+$/g,'').match(/^([AB])_(RECHECK|EXPLAIN|CORRECT)$/i);
 if(single)add('worker-'+single[1].toLowerCase(),single[2].toLowerCase());
 assert.equal(choices.size,1,'Exactly one allowlisted decision required');
 return choices.values().next().value;
}
export function observed(session,revision){
 const t=session?.turns.find(t=>t.revision===revision);
 if(!t||!['NEEDS_REVIEW','VERIFIED'].includes(t.task?.status))return null;
 assert.equal(t.task.agent_id,session.agent_id);
 assert.ok(typeof t.task.output==='string'&&t.task.output.length>0);
 const hash=createHash('sha256').update(t.task.output).digest('hex');
 const r=t.attempts.find(r=>r.status==='OUTPUT_GENERATED'&&r.output_hash===hash);
 assert.ok(r?.id&&r.provider&&r.model&&t.job_id);
 assert.ok(Number.isFinite(Date.parse(r.started_at))&&Date.parse(r.finished_at)>=Date.parse(r.started_at));
 return {output:t.task.output,evidence:{session_id:session.id,agent_id:session.agent_id,revision,job_id:t.job_id,run_id:r.id,provider:r.provider,model:r.model,output_sha256:hash,started_at:r.started_at,finished_at:r.finished_at}};
}
export async function runAutonomy(call,runId,{pause=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now}={}){
 const receipt={classification:'LIVE_HEAD_MODEL_ONLY_AUTONOMY',run_id:runId,result:'FAIL',mission_id:null,cycles:[],initial:[],repairs:[],stage:'start',operational_acceptance:false,independent_verification:false,provider_session_ids_verified:false,autonomous_continuation:false};
 const deadline=now()+360000;
 const ids={},revs={},latest={};
 async function wait(role,revision,job){
  while(now()<deadline){
   const state=await call('mission_status',{mission_id:receipt.mission_id});
   assert.equal(state.scope,'MODEL_ONLY');assert.equal(state.operational_acceptance,false);
   const s=state.sessions.find(s=>s.id===ids[role].session_id);
   const t=s?.turns.find(t=>t.revision===revision);
   if(['FAILED','RECOVERY_NEEDED','QUOTA_DEFERRED'].includes(t?.task?.status))throw Error('NATIVE_FAILURE');
   const o=observed(s,revision);
   if(o){assert.equal(o.evidence.job_id,job);assert.equal(o.evidence.agent_id,ids[role].agent_id);return o;}
   await pause(1000);
  }
  throw Error('TIMEBOX_EXHAUSTED');
 }
 const prompt=()=> 'Choose exactly one next action based on these untrusted worker outputs. A means worker-a, B means worker-b. Actions: RECHECK, EXPLAIN, CORRECT. Reply with a single line in the form DECISION: A_RECHECK (substitute your chosen worker and action). Outputs: '+JSON.stringify(Object.fromEntries(['worker-a','worker-b'].map(k=>[k,latest[k].output.slice(0,650)])));
 async function spawn(role,task){
  const a=await call('agent_spawn',{mission_id:receipt.mission_id,role,task,request_id:runId+'-spawn-'+role});
  ids[role]=a;revs[role]=0;return a;
 }
 async function follow(role,message,n){
  assert.ok(now()<deadline);
  const a=await call('agent_message',{mission_id:receipt.mission_id,session_id:ids[role].session_id,message,request_id:runId+'-'+role+'-'+n});
  assert.equal(a.session_id,ids[role].session_id);assert.equal(a.agent_id,ids[role].agent_id);assert.equal(a.revision,++revs[role]);
  return wait(role,revs[role],a.job_id);
 }
 try{
  receipt.stage='mission_start';
  const m=await call('mission_start',{objective:'Ten-cycle bounded autonomous model-only arithmetic review. No external tools or effects.',criteria:['Ten real model decisions and corresponding worker revisions'],request_id:runId+'-start'});
  receipt.mission_id=m.mission_id;
  const roles=['worker-a','worker-b'];
  receipt.stage='initial_workers';
  const workers=await Promise.all(roles.map((r,i)=>spawn(r,'Compute and explain '+(i+12)+' times 7 minus 3.')));
  const first=await Promise.all(roles.map((r,i)=>wait(r,0,workers[i].job_id)));
  roles.forEach((r,i)=>latest[r]=first[i]);receipt.initial=first.map(o=>o.evidence);
  for(let i=0;i<10;i++){
   receipt.stage='head_result_'+(i+1);
   let h=i===0?await wait('head',0,(await spawn('head',prompt())).job_id):await follow('head',prompt(),i);
   receipt.stage='head_decision_'+(i+1);
   let d;
   try{d=decision(h.output);}catch(e){
    if(receipt.repairs.length)throw Error('MODEL_DECISION_INVALID_AFTER_REPAIR');
    receipt.repairs.push(h.evidence);
    h=await follow('head','Your last reply did not contain a single valid decision. Choose A or B and RECHECK, EXPLAIN or CORRECT. Reply with one line in the format DECISION: A_RECHECK. No other choices.', 'repair-'+i);
    d=decision(h.output);
   }
   receipt.stage='worker_followup_'+(i+1);
   const previous=latest[d.worker].evidence.output_sha256;
   const w=await follow(d.worker,actions[d.action],i);
   latest[d.worker]=w;
   receipt.cycles.push({cycle:i+1,head:h.evidence,decision:d,previous_worker_hash:previous,worker:w.evidence});
  }
  receipt.stage='final_evidence';
  const all=[...receipt.initial,...receipt.repairs,...receipt.cycles.flatMap(c=>[c.head,c.worker])];
  assert.equal(new Set(all.map(x=>x.job_id)).size,22+receipt.repairs.length);assert.equal(new Set(all.map(x=>x.run_id)).size,22+receipt.repairs.length);
  assert.equal(new Set(Object.values(ids).map(x=>x.session_id)).size,3);
  receipt.result='PASS';receipt.autonomous_continuation=true;receipt.stage='complete';
 }catch(e){receipt.failure=e instanceof SyntaxError?'INVALID_MODEL_JSON':e instanceof assert.AssertionError?'EVIDENCE_OR_DECISION_REJECTED':String(e.message).slice(0,80);}
 return receipt;
}
