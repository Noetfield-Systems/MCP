import express from 'express';
import {randomUUID,createHash} from 'node:crypto';
import {q,ownedServer} from './db.mjs';
import {toolUrl} from './security.mjs';
import {guardedManagedGet} from './oauth.mjs';
import {classifyToolError} from './diagnostics.mjs';
import {definitionHash,ownerPassport} from './owner-passport.mjs';

// Foundry's owner-initiated checks are evidence of a specific upstream GET,
// not independent MCP host compatibility or third-party certification.
const slugPattern=/^[a-z][a-z0-9-]{2,48}$/;
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const okName=value=>typeof value==='string'&&/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(value);
const limited=(value,n=120)=>typeof value==='string'?value.slice(0,n):'';
export const isPublicSlug=value=>typeof value==='string'&&slugPattern.test(value);

export function reviewShape(body){
  let value;try{value=JSON.parse(body);}catch{return {kind:'non_json',keys:[]};}
  const walk=(node,depth)=>{
    if(node===null)return {kind:'null'};
    if(Array.isArray(node))return {kind:'array',item:depth<2&&node.length?walk(node[0],depth+1):null};
    if(typeof node!=='object')return {kind:typeof node};
    const keys=Object.keys(node).filter(okName).sort().slice(0,45);
    return {kind:'object',keys,children:depth<2?Object.fromEntries(keys.slice(0,20).map(k=>[k,walk(node[k],depth+1)])):null};
  };
  return walk(value,0);
}

export function curateTools(proposals){
  if(!Array.isArray(proposals)||proposals.length>30)throw Error('INVALID_CURATION_INPUT');
  const scored=proposals.filter(x=>x&&okName(x.name)).map((x,index)=>{
    const desc=limited(x.description,280).toLowerCase(),name=x.name.toLowerCase();
    let score=20,why=[];
    if(/^(get|list|search|find|lookup|fetch)_/.test(name)){score+=20;why.push('Clear read-only discovery task');}
    if(/order|product|customer|review|inventory|pricing|transaction|quote|status|search/.test(name+' '+desc)){
      score+=25;why.push('Direct business decision or user task');
    }
    const required=Array.isArray(x.params)?x.params.filter(p=>p?.required).length:0;
    score-=Math.min(30,required*8);
    if(required===0){score+=12;why.push('Low-friction first call');}
    if(desc.length>=22){score+=8;why.push('Documented purpose');}
    if(/delete|write|create|update|purchase|refund|transfer|execute/.test(name)){score-=50;why.push('Write-like naming; requires manual review');}
    return {name:x.name,score:Math.max(0,Math.min(100,score)),reasons:why,
      manual_review:/delete|write|create|update|purchase|refund|transfer|execute/.test(name),index};
  });
  return scored.sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,5).map(({index,...item})=>item);
}

const remedyMap={
  QUOTA_EXCEEDED:'Review execution limits and legitimate client usage; avoid unbounded retry loops.',
  AUTHORIZATION_REQUIRED:'Reauthorize the upstream connection and verify that this server remains private where required.',
  UPSTREAM_RATE_LIMIT:'Reduce call frequency or review the upstream provider rate limit.',
  UPSTREAM_SERVER_ERROR:'Inspect upstream provider health and retry a single bounded request.',
  UPSTREAM_NOT_FOUND:'Confirm the product or resource identifier and API route.',
  UPSTREAM_ACCESS_DENIED:'Check the upstream permissions; never paste a token into a diagnostic report.',
  UPSTREAM_NETWORK_ERROR:'Validate DNS and HTTPS availability at the upstream provider.',
  UPSTREAM_TIMEOUT:'Reduce payload and check upstream response time; request only essential fields.',
  RESPONSE_TOO_LARGE:'Use pagination or return a smaller upstream response below the response-size limit.',
  INVALID_TOOL_ARGUMENTS:'Review required path/query parameters and the published tool schema.',
  UPSTREAM_POLICY_BLOCK:'Use an approved public HTTPS host and do not rely on redirects or private IPs.',
  TOOL_EXECUTION_ERROR:'Reproduce the failure with a bounded read-only test and inspect the upstream contract.'
};
export function doctorReport(server,{errors=[],checks=[]}={}){
  const published=server.status==='published'&&Boolean(server.published_snapshot);
  const tools=published&&Array.isArray(server.published_snapshot.tools)?server.published_snapshot.tools.length:0;
  const problems=[];
  if(!published)problems.push({code:'NOT_PUBLISHED',remedy:'Test and publish a server revision from Studio.'});
  if(published&&!tools)problems.push({code:'NO_PUBLISHED_TOOLS',remedy:'Publish a revision with at least one supported GET tool.'});
  if(server.has_unpublished_changes)problems.push({code:'DRAFT_DIFFERS_FROM_LIVE',remedy:'Live clients still use the last published revision; review and explicitly publish your changes.'});
  for(const e of errors.slice(0,5))if(e.error_code&&Number(e.calls)>0)
    problems.push({code:e.error_code,observed_calls:Number(e.calls),remedy:remedyMap[e.error_code]||remedyMap.TOOL_EXECUTION_ERROR});
  if(checks.some(c=>c.drift===true))problems.push({code:'CONTRACT_DRIFT_DETECTED',remedy:'Review the latest owner-initiated response schema and accept a new baseline only after verifying the change.'});
  return {scope:'foundry_published_config_and_observed_owner_events',runtime_mcp_probe:'not_performed_by_this_report',
    independent_certification:false,configuration_ready:published&&tools>0,
    issues:problems,latest_owner_check:checks[0]?{outcome:checks[0].outcome,at:checks[0].created_at,client_label:checks[0].client_label||'web_studio',client_label_source:checks[0].client_label_source||'product_ui'}:null};
}

export function normalizeClientLabel(value='web_studio'){
 const allowed=['web_studio','claude_code','codex','opencode','other'];
 if(!allowed.includes(value))throw Error('INVALID_CLIENT_LABEL');
 return value;
}
export function normalizeClientLabelSource(value='product_ui'){
 if(!['product_ui','caller_asserted'].includes(value))throw Error('INVALID_CLIENT_LABEL_SOURCE');
 return value;
}
export async function verificationLabSnapshot(server){
 const [tools,checks,errors,external]=await Promise.all([
  q('SELECT id,name,description,params FROM tools WHERE server_id=$1 ORDER BY name',[server.id]),
  q('SELECT r.id,r.tool_id,r.tool_name,r.outcome,r.error_code,r.duration_ms,r.shape,r.schema_hash,r.baseline_hash,r.drift,r.client_label,r.client_label_source,r.created_at,t.name AS current_name,b.shape AS accepted_shape FROM integration_test_receipts r LEFT JOIN tools t ON t.id=r.tool_id LEFT JOIN integration_contract_baselines b ON b.tool_id=r.tool_id AND b.server_id=r.server_id WHERE r.server_id=$1 ORDER BY r.created_at DESC LIMIT 30',[server.id]),
  q("SELECT error_code,count(*)::int AS calls FROM tool_events WHERE server_id=$1 AND success=false AND error_code IS NOT NULL AND created_at>now()-interval '30 days' GROUP BY error_code ORDER BY calls DESC LIMIT 8",[server.id]),
  q("SELECT count(*)::int AS calls,count(*) FILTER(WHERE success=true)::int AS succeeded FROM tool_events WHERE server_id=$1 AND created_at>now()-interval '30 days'",[server.id])
 ]);
 return {server:{id:server.id,name:server.name,status:server.status,visibility:server.visibility,has_unpublished_changes:server.has_unpublished_changes,published_revision:server.published_revision},tools:tools.rows,checks:checks.rows,external_calls_30d:external.rows[0]||{calls:0,succeeded:0},doctor:doctorReport(server,{errors:errors.rows,checks:checks.rows}),caveat:'Owner-run checks record bounded GET evidence only; they do not independently certify an external host or prove write-operation safety.'};
}
export async function runVerificationChecks(server,user,suite,{clientLabel='web_studio',clientLabelSource='product_ui'}={}){
 const label=normalizeClientLabel(clientLabel),labelSource=normalizeClientLabelSource(clientLabelSource);
 if(!Array.isArray(suite)||suite.length<1||suite.length>5)throw Error('TEST_SUITE_MUST_HAVE_1_TO_5_CASES');
 if(suite.some(x=>!x||typeof x.tool_id!=='string'||!x.args||typeof x.args!=='object'||Array.isArray(x.args)||JSON.stringify(x.args).length>1500))throw Error('INVALID_TEST_CASE');
 const count=await q("SELECT count(*)::int AS calls FROM integration_test_receipts WHERE server_id=$1 AND created_at>now()-interval '24 hours'",[server.id]);
 if(count.rows[0].calls+suite.length>40)throw Error('DAILY_TEST_BUDGET_REACHED');
 const results=[];
 for(const entry of suite){
  const {rows}=await q('SELECT * FROM tools WHERE id=$1 AND server_id=$2',[entry.tool_id,server.id]);
  if(!rows.length)throw Error('TOOL_NOT_FOUND');
  const tool=rows[0];
  if(String(tool.method||'GET').toUpperCase()!=='GET')throw Error('READONLY_TEST_REQUIRES_GET');
  const {rows:baselineRows}=await q('SELECT shape,schema_hash FROM integration_contract_baselines WHERE tool_id=$1 AND server_id=$2',[tool.id,server.id]);
  const baseline=baselineRows[0]||null;
  const started=Date.now();let outcome='passed',errorCode=null,shape=null,fingerprint=null;
  try{
   const target=toolUrl(tool,entry.args);
   const result=await guardedManagedGet(server,user,target);
   shape=reviewShape(result.body);fingerprint=sha(shape);
  }catch(e){outcome='failed';errorCode=classifyToolError(e);}
  const duration=Math.max(0,Date.now()-started);
  const receiptId=randomUUID();
  await q(`INSERT INTO integration_test_receipts(id,server_id,tool_id,tool_name,outcome,error_code,duration_ms,shape,schema_hash,baseline_hash,drift,definition_hash,auth_binding,client_label,client_label_source)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15)`,
   [receiptId,server.id,tool.id,tool.name,outcome,errorCode,duration,shape?JSON.stringify(shape):null,fingerprint,baseline?.schema_hash||null,!!(fingerprint&&baseline&&fingerprint!==baseline.schema_hash),definitionHash(tool),tool.auth_binding||'none',label,labelSource]);
  results.push({id:receiptId,tool_id:tool.id,tool_name:tool.name,outcome,error_code:errorCode,duration_ms:duration,contract_status:fingerprint?(baseline?(fingerprint===baseline.schema_hash?'matches_baseline':'drift_detected'):'baseline_not_accepted'):'unavailable',schema_hash:fingerprint,definition_hash:definitionHash(tool),client_label:label,client_label_source:labelSource});
 }
 return {results,all_passed:results.every(x=>x.outcome==='passed'),client_label:label,client_label_source:labelSource,independent_host_compatibility:'not_tested',note:'The suite records owner-authorized GET checks and response-shape evidence. It does not certify external client compatibility, writes, or production safety.'};
}
export async function acceptVerificationBaseline(server,toolId,expectedSchemaHash){
  const tool=await q('SELECT id FROM tools WHERE id=$1 AND server_id=$2',[toolId,server.id]);
  if(!tool.rows.length)throw Error('TOOL_NOT_FOUND');
  const checks=await q("SELECT shape,schema_hash,created_at FROM integration_test_receipts WHERE tool_id=$1 AND server_id=$2 AND outcome='passed' ORDER BY created_at DESC LIMIT 1",[toolId,server.id]);
  if(!checks.rows.length||!checks.rows[0].schema_hash)throw Error('NO_SUCCESSFUL_CONTRACT_CHECK');
  if(expectedSchemaHash!==checks.rows[0].schema_hash)throw Error('LATEST_SCHEMA_HASH_REQUIRED');
  await q("INSERT INTO integration_contract_baselines(tool_id,server_id,shape,schema_hash,accepted_at) VALUES($1,$2,$3::jsonb,$4,now()) ON CONFLICT(tool_id) DO UPDATE SET shape=excluded.shape,schema_hash=excluded.schema_hash,accepted_at=now()",
    [toolId,server.id,JSON.stringify(checks.rows[0].shape),checks.rows[0].schema_hash]);
  return {accepted:true,schema_hash:checks.rows[0].schema_hash,source:'explicit_owner_action',note:'Baseline accepted; no published server revision was changed.'};
}

export function verificationLabRouter({auth}){
  const router=express.Router();
  const error=(res,status,code)=>res.status(status).json({error:code});
  const owned=async(req,res)=>{
    const server=await ownedServer(req.params.id,req.user.id);
    if(!server){error(res,404,'SERVER_NOT_FOUND');return null;}
    return server;
  };
  router.post('/api/lab/curate',auth,(req,res)=>{
    try{return res.json({suggestions:curateTools(req.body?.tools),method:'deterministic_heuristics',
      note:'Recommendations are not imported, tested or published. Review supported GET tools in Studio before acting.'});}
    catch{return error(res,400,'INVALID_CURATION_INPUT');}
  });
  router.get('/api/lab/servers/:id',auth,async(req,res)=>{
  const server=await owned(req,res);if(!server)return;
  res.set('Cache-Control','no-store');
  return res.json(await verificationLabSnapshot(server));
 });
 router.get('/api/lab/servers/:id/passport',auth,async(req,res)=>{
    const server=await owned(req,res);if(!server)return;
    const [tools,checks,writes,source,bindings]=await Promise.all([
      q('SELECT name,method,url,params,write_policy FROM tools WHERE server_id=$1 ORDER BY name',[server.id]),
      q('SELECT DISTINCT ON (tool_name) id,tool_name,outcome,error_code,schema_hash,baseline_hash,drift,definition_hash,auth_binding,created_at FROM integration_test_receipts WHERE server_id=$1 ORDER BY tool_name,created_at DESC,id DESC',[server.id]),
      q('SELECT DISTINCT ON (tool_name) tool_name,receipt_id,state,receipt,updated_at FROM managed_write_receipts WHERE server_id=$1 ORDER BY tool_name,updated_at DESC,receipt_id DESC',[server.id]),
      q('SELECT baseline_signature,last_sha256,checked_at,drift_observations FROM openapi_spec_baselines WHERE server_id=$1 AND owner_id=$2',[server.id,req.user.id]),
      q("SELECT EXISTS(SELECT 1 FROM server_oauth_bindings WHERE server_id=$1) AS oauth, EXISTS(SELECT 1 FROM server_upstream_keys WHERE server_id=$1) AS byok",[server.id])
    ]);
    const b=bindings.rows[0];res.setHeader('Cache-Control','no-store');
    return res.json(ownerPassport(server,tools.rows,checks.rows,writes.rows,source.rows[0],b.oauth&&b.byok?'conflicting':b.oauth?'oauth':b.byok?'upstream_key':'none'));
  });
  router.post('/api/lab/servers/:id/checks',auth,async(req,res)=>{
  const server=await owned(req,res);if(!server)return;
  try{
   return res.json(await runVerificationChecks(server,req.user,req.body?.checks,{clientLabel:'web_studio',clientLabelSource:'product_ui'}));
  }catch(e){
   const status=({TEST_SUITE_MUST_HAVE_1_TO_5_CASES:400,INVALID_TEST_CASE:400,DAILY_TEST_BUDGET_REACHED:429,TOOL_NOT_FOUND:404,READONLY_TEST_REQUIRES_GET:400,INVALID_CLIENT_LABEL:400,INVALID_CLIENT_LABEL_SOURCE:400})[e.message]||500;
   return error(res,status,status===500?'VERIFICATION_UNAVAILABLE':e.message);
  }
 });
 router.post('/api/lab/servers/:id/baselines/:toolId/accept',auth,async(req,res)=>{
     const server=await owned(req,res);if(!server)return;
     try{return res.json(await acceptVerificationBaseline(server,req.params.toolId,req.body?.expected_schema_hash));}
     catch(e){
       const status=({TOOL_NOT_FOUND:404,NO_SUCCESSFUL_CONTRACT_CHECK:409,LATEST_SCHEMA_HASH_REQUIRED:409})[e.message]||500;
       return error(res,status,status===500?'BASELINE_ACCEPTANCE_UNAVAILABLE':e.message);
     }
   });
  return router;
}
