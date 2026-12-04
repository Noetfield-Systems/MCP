// Proposed advisory evaluator; no dispatch, mutation, runtime authority or financial effect.
export function evaluatePlan(p, disabled=[]){
 const errors=[], ignore=new Set(disabled);
 const bad=(id,detail)=>{if(!ignore.has(id))errors.push({id,detail})};
 const str=x=>typeof x==="string"&&x.trim().length>0;
 const arr=x=>Array.isArray(x)?x:[];
 if(!p||typeof p!=="object"||Array.isArray(p))return {ok:false,errors:[{id:"PLAN_AUDIENCE",detail:"object required"}],runnable:[],disabled:[...ignore],mode:"advisory_repair_only"};
 if(!["FOUNDER","AGENT"].includes(p.audience)||!str(p.purpose)||!str(p.objective))bad("PLAN_AUDIENCE","recipient, purpose, objective required");
 // Malformed entries are findings, not exceptions in the planning caller.
 for(const key of ["sources","targets","tasks","external_receipts","options","completed_work"]){
  if(p[key]!==undefined&&(!Array.isArray(p[key])||p[key].some(x=>!x||typeof x!=="object"||Array.isArray(x))))bad("PLAN_SHAPE","invalid "+key);
 }
 if(arr(p.tasks).some(t=>t&&t.dependencies!==undefined&&(!Array.isArray(t.dependencies)||t.dependencies.some(d=>!d||typeof d!=="object"||Array.isArray(d)))))bad("PLAN_SHAPE","invalid dependencies");
 if(errors.some(e=>e.id==="PLAN_SHAPE"))return {ok:false,errors,runnable:[],disabled:[...ignore],mode:"advisory_repair_only"};
 const sources=arr(p.sources),sourceIds=new Set(sources.filter(x=>str(x.id)&&str(x.ref)&&["OBSERVED","INFERRED","HYPOTHESIS","UNKNOWN"].includes(x.kind)&&str(x.finding)).map(x=>x.id));
 if(p.material!==false&&(!sources.some(x=>x.kind==="OBSERVED"&&sourceIds.has(x.id))||sourceIds.size!==sources.length))bad("PLAN_EVIDENCE","material plan requires inspected sources with provenance and findings");
 const targets=arr(p.targets),tids=new Set();
 for(const t of targets){if(!str(t.id)||tids.has(t.id)||!str(t.metric)||!Object.hasOwn(t,"baseline")||!Object.hasOwn(t,"desired")||!str(t.measurement)||Object.hasOwn(t,"priority")||Object.hasOwn(t,"dependencies"))bad("PLAN_TARGET","invalid or mistyped target "+t.id);tids.add(t.id)}
 const tasks=arr(p.tasks),byId=new Map(tasks.map(t=>[t.id,t])),receipts=new Map(arr(p.external_receipts).map(r=>[r.id,r]));
 const material=p.material!==false;
 const observed=new Set(sources.filter(s=>s.kind==="OBSERVED"&&sourceIds.has(s.id)).map(s=>s.id));
 const options=arr(p.options), optionIds=new Set(options.map(o=>o.id));
 if(material){
  if(!["DEEP","STRATEGIC"].includes(p.mode)||!options.length||optionIds.size!==options.length||!optionIds.has(p.selected_option)||!str(p.selection_reason)||options.some(o=>!str(o.id)||!str(o.strategy)||!str(o.objective_contribution)||!str(o.economic_impact)||!str(o.evidence_quality)||!str(o.time_to_outcome)||!str(o.resources)||!str(o.opportunity_cost)||!str(o.reversibility)||!str(o.dependencies)||!str(o.failure_risk))||options.length<2&&!str(p.single_option_reason))bad("PLAN_OPTIONS","compare feasible strategies or explain why only one is feasible");
  if(p.audience==="FOUNDER"&&!str(p.decision_requested))bad("PLAN_AUDIENCE","Founder brief needs a decision, not an execution checklist");
  if(p.audience==="AGENT"&&tasks.length===0)bad("PLAN_TASK","material execution projection needs actions");
 }
 const completed=arr(p.completed_work), completedIds=new Set(completed.map(c=>c.task_id));
 if(completedIds.size!==completed.length||completed.some(c=>!str(c.task_id)||!str(c.receipt)||!observed.has(c.source_id)))bad("PLAN_PRIOR_WORK","completed work requires distinct IDs and observed receipt source");
 const receiptList=arr(p.external_receipts);
 if(receipts.size!==receiptList.length||receiptList.some(r=>!str(r.id)||typeof r.verified!=="boolean"||r.verified&&!observed.has(r.source_id)))bad("PLAN_RECEIPT","external receipt must have distinct identity; verified requires observed evidence");
 const actions=new Set();
 for(const t of tasks){
  const action=JSON.stringify([t.owner,t.action]);
  if(!str(t.id)||!str(t.owner)||!str(t.action)||!str(t.expected_receipt)||!tids.has(t.target_id)||actions.has(action)||!["P0","P1","P2","P3","P4"].includes(t.priority)||!["READY","DONE","BLOCKED","WAITING_EXTERNAL"].includes(t.state))bad("PLAN_TASK","invalid or duplicate task "+t.id);
  actions.add(action);
  if(material&&p.audience==="AGENT"&&(!str(t.outcome)||!arr(t.tools).length||arr(t.tools).some(x=>!str(x))||!str(t.resource_estimate)||!str(t.acceptance)||!str(t.on_success)||!str(t.on_failure)||!arr(t.evidence_ids).length||arr(t.evidence_ids).some(id=>!sourceIds.has(id))))bad("PLAN_ACCEPTANCE","missing actionable evidence, tools, resources, acceptance or continuation "+t.id);
  if(completedIds.has(t.id)&&t.state!=="DONE")bad("PLAN_PRIOR_WORK","completed task reopened "+t.id);
  if(t.state==="DONE"&&!completedIds.has(t.id))bad("PLAN_PRIOR_WORK","DONE requires recorded completion "+t.id);
  if(t.priority==="P0"&&(!str(t.urgency?.consequence)||!observed.has(t.urgency?.source_id)||!Number.isFinite(Date.parse(t.urgency?.review_at))||!Number.isFinite(Date.parse(p.as_of))||Date.parse(t.urgency?.review_at)<=Date.parse(p.as_of)))bad("PLAN_P0","unjustified or stale P0 "+t.id);
  for(const d of arr(t.dependencies)){if(!str(d.reason)||(!byId.has(d.id)&&!receipts.has(d.id))||tids.has(d.id)||d.id===t.id)bad("PLAN_DAG","invalid dependency "+t.id+" -> "+d.id)}
  if(["BLOCKED","WAITING_EXTERNAL"].includes(t.state)&&(!str(t.wait?.reason)||!str(t.wait?.next_action)||!str(t.wait?.review_at)||!sourceIds.has(t.wait?.source_id)))bad("PLAN_CONTINUE","unscoped wait "+t.id);
 }
 if(tasks.length!==byId.size||tasks.some(t=>tids.has(t.id))||[...receipts.keys()].some(id=>tids.has(id)||byId.has(id)))bad("PLAN_DAG","ambiguous identities");
 const visiting=new Set(),visited=new Set();
 function visit(id){if(visiting.has(id)){bad("PLAN_DAG","dependency cycle "+id);return}if(visited.has(id)||!byId.has(id))return;visiting.add(id);for(const d of arr(byId.get(id).dependencies))visit(d.id);visiting.delete(id);visited.add(id)}
 for(const t of tasks)visit(t.id);
 const runnable=tasks.filter(t=>t.state==="READY"&&arr(t.dependencies).every(d=>byId.get(d.id)?.state==="DONE"||receipts.get(d.id)?.verified===true)).map(t=>t.id);
 if(p.global_wait===true&&runnable.length)bad("PLAN_CONTINUE","global wait hides independent runnable tasks");
 return {ok:errors.length===0,errors,runnable,disabled:[...ignore],mode:"advisory_repair_only"};
}
