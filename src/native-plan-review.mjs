import {reviewCandidate,scopedCompile,canonicalRevision} from './planning-canonical.mjs';
import {canonicalRevise} from './planning-portable.mjs';
const rows=x=>Array.isArray(x)?x:[];
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const planContract='After your readable Markdown plan, append one fenced noetfield-plan JSON object. Use mode QUICK/material false for simple tasks; DEEP/material true only for researched complex tasks. Include purpose, mode, material, targets [{id,metric,baseline,desired,measurement}], tasks [{id,owner,action,target_id,expected_receipt,priority,state,dependencies:[{id,reason}],outcome,tools,resource_estimate,acceptance,on_success,on_failure,evidence_ids}], options (for DEEP include id,strategy,objective_contribution,economic_impact,evidence_quality,time_to_outcome,resources,opportunity_cost,reversibility,dependencies,failure_risk), selected_option, selection_reason, single_option_reason if applicable, external_receipts and completed_work. Use only host observation_id values as evidence_ids. Do not create verified receipts or DONE tasks; a read alone does not prove completion. For unknown baseline use null. Keep IDs short and output compact. No execution authority.';
export function reviewNativePlan({answer,objective,receipts,asOf=new Date().toISOString(),prior=null}){
 const sourceRecords=rows(receipts).filter(r=>r.verified===true&&!r.kind&&/^R[1-9][0-9]*$/.test(r.observation_id||'')&&/^[a-f0-9]{64}$/.test(r.result_sha256||'')&&typeof r.source==='string'&&typeof r.tool==='string'&&Number.isFinite(Date.parse(r.observed_at))).map(r=>({id:r.observation_id,ref:r.source+'#'+r.tool+'@sha256:'+r.result_sha256,kind:'OBSERVED',finding:'Host observed successful read of '+r.tool+'; returned content digest '+r.result_sha256+'. Not independent confirmation of claims in returned content.',inspected_at:r.observed_at}));
 const base={revision:canonicalRevision,authority:'NONE',source_records:sourceRecords,independent_completion_verified:false};
 const matches=[...String(answer).matchAll(/^```noetfield-plan[ \t]*\r?\n([\s\S]*?)^\x60\x60\x60[ \t]*$/gm)];
 if(matches.length!==1)return {...base,status:'STRUCTURED_CANDIDATE_MISSING',issues:[{code:'PLAN_FORMAT'}],actions:[]};
 let raw;
 try{raw=JSON.parse(matches[0][1]);if(!object(raw)||matches[0][1].length>30000)throw Error('shape')}catch{return {...base,status:'STRUCTURED_CANDIDATE_INVALID',issues:[{code:'PLAN_FORMAT'}],actions:[]}}
 const candidate={...raw,schema:canonicalRevision.schema,audience:'AGENT',objective,as_of:asOf,sources:sourceRecords};
 // Model-generated completion and settlement labels are not owner evidence.
 if(rows(candidate.completed_work).length||rows(candidate.tasks).some(t=>t?.state==='DONE')||rows(candidate.external_receipts).some(r=>r?.verified===true))return {...base,status:'REPAIR_UNVERIFIED_COMPLETION',issues:[{code:'PLAN_PRIOR_WORK_OR_RECEIPT'}],actions:[]};
 if(rows(candidate.tasks).some(t=>rows(t?.evidence_ids).some(id=>!sourceRecords.some(s=>s.id===id))))return {...base,status:'REPAIR_SOURCE_BINDING',issues:[{code:'PLAN_EVIDENCE_ID'}],actions:[]};
 // Treat source data as observed tool invocation, not external receipt authority.
 if(prior?.candidate&&canonicalRevise({prior:prior.candidate,candidate}).status==='PRESERVE_COMPLETED')return {...base,status:'PRESERVE_COMPLETED',actions:[],issues:[{code:'PLAN_PRIOR_WORK'}]};
 try{const review=reviewCandidate(candidate),compiled=scopedCompile(candidate);return {...base,status:review.ok?'CANONICAL_CANDIDATE':'REPAIR_CANDIDATE',candidate,issues:review.issues,actions:compiled.actions,waiting:compiled.waiting,repairs:compiled.repairs}}catch{return {...base,status:'REPAIR_CANDIDATE',issues:[{code:'PLAN_SHAPE'}],actions:[]}}
}
