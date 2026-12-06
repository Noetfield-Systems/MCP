// Bounded runtime-owned model Head, using native Fabric queue and existing Postgres.
import {createHash} from 'node:crypto';
import {q,pool} from './db.mjs';
import {lookupHeadOwner} from './head-agent-owner-lookup.mjs';
const FABRIC='https://noetfield-agent-fabric-staging-staging.up.railway.app';
const FOUNDRY='https://mcp.noetfield.com';
const root='/api/head-agent/v1';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const CHECKS=Object.freeze([
 ['C01','Foundry health',FOUNDRY+'/healthz',['ok'],true],
 ['C02','Foundry product',FOUNDRY+'/healthz',['product'],'MCP Foundry'],
 ['C03','Foundry persistence',FOUNDRY+'/healthz',['store'],'postgres'],
 ['C04','Foundry builder',FOUNDRY+'/api/status',['features','builder'],true],
 ['C05','Foundry OpenAPI',FOUNDRY+'/api/status',['features','openapi'],true],
 ['C06','Foundry managed MCP',FOUNDRY+'/api/status',['features','managed_mcp'],true],
 ['C07','Foundry published revisions',FOUNDRY+'/api/status',['features','published_revisions'],true],
 ['C08','Fabric health',FABRIC+'/healthz',['status'],'ok'],
 ['C09','Fabric identity',FABRIC+'/healthz',['service'],'noetfield-agent-fabric'],
 ['C10','Foundry deployed SHA',FOUNDRY+'/api/status',['deployment','git_sha'],null]
]);
const ROLES=['A','B','C'];
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function jsonAnswer(raw){
 if(typeof raw!=='string'||raw.length>8000)throw Error('INVALID_MODEL_OUTPUT');
 const t=raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1');
 let obj;try{obj=JSON.parse(t)}catch{throw Error('MODEL_JSON_INVALID')}
 if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('MODEL_OBJECT_REQUIRED');
 return obj;
}
export function decision(raw,pending,counts){
 const d=jsonAnswer(raw);
 if(Object.keys(d).sort().join(',')!=='check,worker'||!pending.includes(d.check)||!ROLES.includes(d.worker)||counts[d.worker]>=4)throw Error('HEAD_DECISION_OUT_OF_SCOPE');
 return d;
}
export function verifyValue(raw,first,second,expected){
 const d=jsonAnswer(raw);
 if(Object.keys(d).join(',')!=='value')throw Error('WORKER_SCHEMA_INVALID');
 return eq(d.value,first)&&eq(first,second)&&(expected===null?typeof first==='string'&&/^[a-f0-9]{40}$/i.test(first):eq(first,expected));
}
async function observe(check){
 const [,label,url,path]=check;
 const r=await fetch(url,{redirect:'error',cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('SOURCE_HTTP_'+r.status);
 const body=await r.json(),value=path.reduce((v,k)=>v?.[k],body);
 if(!['boolean','number','string'].includes(typeof value)||String(value).length>200)throw Error('SOURCE_VALUE_INVALID');
 return {label,url,value,body_sha256:hash(body),observed_at:new Date().toISOString(),http:r.status};
}
function prompt(pending,counts,last){
 return 'HEAD decision. Select one pending check and an available specialist. Return ONLY JSON {"check":"C01","worker":"A"} using actual eligible IDs. Pending: '+JSON.stringify(CHECKS.filter(c=>pending.includes(c[0])).map(c=>[c[0],c[1]]))+'. Specialist completed dispatch counts (max 4 each): '+JSON.stringify(counts)+'. Prior outcome: '+(last?JSON.stringify(last):'none')+'. No tools, prose, or external actions. Choose exactly one check.';
}
export async function runAutonomy(){
 const run=process.env.HEAD_AGENT_AUTONOMY_RUN_ID;
 if(!/^[-A-Za-z0-9_]{12,48}$/.test(run||''))throw Error('INVALID_RUN_ID');
 const owner=process.env.HEAD_AGENT_OWNER_ID,key=process.env.HEAD_AGENT_BRIDGE_KEY;
 const identity=await lookupHeadOwner(q,process.env);
 if(identity.status!=='VERIFIED_GOOGLE_LINK'||identity.account_id!==owner||!key||key.length<32)throw Error('OWNER_OR_BRIDGE_NOT_VERIFIED');
 await q('CREATE TABLE IF NOT EXISTS head_agent_autonomy_runs(run_id text PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id),state jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now())');
 const lock=await pool.connect();let locked=false;
 try{
  locked=(await lock.query('SELECT pg_try_advisory_lock(hashtext($1)) AS ok',['head-agent:'+run])).rows[0].ok;if(!locked)return;
  const init={classification:'LIVE_HEAD_READ_ONLY_REHEARSAL',status:'RUNNING',run_id:run,worker_mission:null,head_mission:null,workers:{},head:null,cycles:[],pending:CHECKS.map(x=>x[0]),counts:{A:0,B:0,C:0},current:null,operational_acceptance:false,independent_verification:false};
  await q('INSERT INTO head_agent_autonomy_runs(run_id,owner_id,state) VALUES($1,$2,$3::jsonb) ON CONFLICT DO NOTHING',[run,owner,JSON.stringify(init)]);
  const row=(await q('SELECT owner_id,state FROM head_agent_autonomy_runs WHERE run_id=$1',[run])).rows[0];
  if(row.owner_id!==owner)throw Error('OWNER_MISMATCH');
  const st=row.state;
  if(st.status!=='RUNNING')return;
  const save=()=>q('UPDATE head_agent_autonomy_runs SET state=$3::jsonb,updated_at=now() WHERE run_id=$1 AND owner_id=$2',[run,owner,JSON.stringify(st)]);
  const req=async(path,body)=>{
   const res=await fetch(FABRIC+root+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'X-Head-Owner':owner,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!res.ok)throw Error('FABRIC_HTTP_'+res.status);
   return res.json();
  };
  const requestId=suffix=>run+'-'+suffix;
  const start=async(kind)=>req('/missions',{objective:kind==='head'?'Select and route ten bounded live infrastructure checks using actual worker feedback.':'Analyze observed infrastructure readbacks only, no external effects.',criteria:['Actual native provider execution','Bounded read-only task'],request_id:requestId(kind)});
  const spawn=(mid,role,task,id)=>req('/missions/'+mid+'/agents',{role,task,request_id:requestId(id)});
  const message=(mid,sid,body,id)=>req('/missions/'+mid+'/agents/'+sid+'/messages',{message:body,request_id:requestId(id)});
  async function result(mid,sid,jid){
   const end=Date.now()+90000;
   while(Date.now()<end){
    const state=await req('/missions/'+mid);
    const s=state.sessions.find(x=>x.id===sid),turn=s?.turns.find(x=>x.job_id===jid);
    if(turn&&['FAILED','RECOVERY_NEEDED','QUOTA_DEFERRED'].includes(turn.task.status))throw Error('NATIVE_'+turn.task.status);
    if(turn&&['NEEDS_REVIEW','VERIFIED'].includes(turn.task.status)){
     const raw=turn.task.output;
     if(typeof raw!=='string')throw Error('MISSING_MODEL_RESULT');
     const h=createHash('sha256').update(raw).digest('hex');
     const r=turn.attempts.find(x=>x.status==='OUTPUT_GENERATED'&&x.output_hash===h);
     if(!r||!r.id||!r.provider||!r.model)throw Error('MISSING_RUN_RECEIPT');
     return {raw,receipt:{session_id:sid,agent_id:s.agent_id,job_id:jid,run_id:r.id,provider:r.provider,model:r.model,started_at:r.started_at,finished_at:r.finished_at,output_sha256:h,revision:turn.revision}};
    }
    await sleep(700);
   }
   throw Error('NATIVE_TIMEOUT');
  }
  try{
   if(!st.worker_mission){st.worker_mission=(await start('workers')).mission_id;await save()}
   if(!st.head_mission){st.head_mission=(await start('head')).mission_id;await save()}
   for(const role of ROLES)if(!st.workers[role]){const a=await spawn(st.worker_mission,'specialist-'+role,'Prepare for bounded public service health analysis. Respond ready only.','worker-'+role);st.workers[role]={session_id:a.session_id,agent_id:a.agent_id,job_id:a.job_id};await save()}
   for(const role of ROLES)if(!st.workers[role].ready){const a=st.workers[role];a.ready=(await result(st.worker_mission,a.session_id,a.job_id)).receipt;await save()}
   for(let i=st.cycles.length;i<10;i++){
    if(!st.current){st.current={cycle:i+1,prompt:prompt(st.pending,st.counts,st.cycles.at(-1)?{check:st.cycles.at(-1).decision.check,passed:st.cycles.at(-1).passed}:null)};await save()}
    const c=st.current;
    if(!c.head_job){
     const a=st.head?await message(st.head_mission,st.head.session_id,c.prompt,'head-'+i):await spawn(st.head_mission,'head-controller',c.prompt,'head-'+i);
     st.head={session_id:a.session_id,agent_id:a.agent_id};c.head_job=a.job_id;await save();
    }
    if(!c.decision){const a=await result(st.head_mission,st.head.session_id,c.head_job);c.head_receipt=a.receipt;c.decision=decision(a.raw,st.pending,st.counts);await save()}
    const check=CHECKS.find(x=>x[0]===c.decision.check),worker=st.workers[c.decision.worker];
    if(!c.observation){c.observation=await observe(check);await save()}
    if(!c.worker_job){
     const a=await message(st.worker_mission,worker.session_id,'Analyze current observed '+c.observation.label+'. Source field value: '+JSON.stringify(c.observation.value)+'. Return ONLY JSON {"value":<the exact observed value>}. Do not infer or use previous answers.','check-'+i);
     c.worker_job=a.job_id;await save();
    }
    if(!c.worker_receipt){const a=await result(st.worker_mission,worker.session_id,c.worker_job);c.worker_receipt=a.receipt;c.worker_output=jsonAnswer(a.raw);await save()}
    if(!c.verifier_observation){c.verifier_observation=await observe(check);await save()}
    c.passed=verifyValue(JSON.stringify(c.worker_output),c.observation.value,c.verifier_observation.value,check[4]);
    st.counts[c.decision.worker]++;
    if(c.passed)st.pending=st.pending.filter(x=>x!==c.decision.check);
    st.cycles.push(c);st.current=null;await save();
   }
   st.status=st.pending.length===0?'PASS':'FAIL_CRITERIA';st.finished_at=new Date().toISOString();await save();
  }catch(e){st.status='FAILED';st.error=String(e.message||e.name).slice(0,100);st.finished_at=new Date().toISOString();await save()}
 }finally{if(locked)await lock.query('SELECT pg_advisory_unlock(hashtext($1))',['head-agent:'+run]).catch(()=>{});lock.release()}
}
