import express from 'express';
import {randomUUID} from 'node:crypto';
import {q} from './db.mjs';
import {sha,token} from './security.mjs';
import {digest,secureAccessSigner,secureAccessVerificationKeys} from './secure-access-signing.mjs';
import {openExternalSource} from './external-mcp.mjs';

const base='/api/secure-access/v1';
const scope='secure-access:v1';
const audience='https://mcp.noetfield.com'+base;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const operation=/^[A-Za-z0-9_-]{1,64}$/;
const fingerprint=/^[a-f0-9]{64}$/;
const grantFields=['project_id','workload_id','source_id','operation'];
const hasFields=(value,required,optional=[])=>value&&typeof value==='object'&&!Array.isArray(value)&&
 required.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>required.includes(key)||optional.includes(key));

export async function initSecureAccessV1(query=q){
 await query(`
  CREATE TABLE IF NOT EXISTS secure_access_grants(
   key_id uuid PRIMARY KEY REFERENCES api_keys(id) ON DELETE CASCADE,
   owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   project_id uuid NOT NULL,
   workload_id uuid NOT NULL,
   source_id uuid NOT NULL,
   operation text NOT NULL,
   FOREIGN KEY(project_id,owner_id) REFERENCES chat_projects(id,owner_id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS secure_access_approvals(
   owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   id uuid NOT NULL,
   binding jsonb NOT NULL,
   binding_sha256 text NOT NULL,
   state text NOT NULL CHECK(state IN ('pending','approved','denied','consumed')),
   expires_at timestamptz NOT NULL,
   decided_at timestamptz,
   decided_by uuid,
   audit_id uuid UNIQUE,
   envelope jsonb,
   PRIMARY KEY(owner_id,id)
  );
  ALTER TABLE secure_access_grants ADD COLUMN IF NOT EXISTS deployment_epoch text;
  ALTER TABLE secure_access_approvals ADD COLUMN IF NOT EXISTS deployment_epoch text;
  ALTER TABLE secure_access_approvals ADD COLUMN IF NOT EXISTS dispatched_at timestamptz;
  CREATE INDEX IF NOT EXISTS secure_access_pending ON secure_access_approvals(owner_id,expires_at)
   WHERE state='pending';
 `);
}

const approvalView=row=>({
 binding:row.binding,binding_sha256:row.binding_sha256,
 state:row.expired&&['pending','approved'].includes(row.state)?'expired':row.state,
 expires_at:row.expires_at
});
const executionView=row=>row.envelope??{state:'outcome_unknown',audit_id:row.audit_id};
const approvalColumns='id,binding,binding_sha256,state,expires_at,expires_at<=now() AS expired,audit_id,envelope';
const boundTo=(row,grant)=>row&&grantFields.every(field=>row.binding[field]===grant[field]);

function argumentsDigest(args){
 if(!args||typeof args!=='object'||Array.isArray(args)||Buffer.byteLength(JSON.stringify(args))>30000)return null;
 try{return digest(args)}catch{return null}
}

export function secureAccessV1Router({auth,readKey,query=q,open=openExternalSource,signer=secureAccessSigner(),retiredKeys,epoch=process.env.FOUNDRY_SECURE_ACCESS_EPOCH??(process.env.NODE_ENV==='production'?null:'local')}){
 const router=express.Router();
 if(retiredKeys===undefined){
  try{retiredKeys=secureAccessVerificationKeys()}
  catch{retiredKeys=new Map();signer=null}
 }
 const enabled=typeof epoch==='string'&&(epoch==='local'&&process.env.NODE_ENV!=='production'||uuid.test(epoch));
 const fail=(res,status,error)=>res.status(status).json({error});
 const wrap=fn=>async(req,res)=>{
  try{return await fn(req,res)}catch{return fail(res,503,'SECURE_ACCESS_UNAVAILABLE')}
 };
 const json=req=>req.is('application/json');
 const ref=req=>uuid.test(req.params.id);
 const accountApproval=async(owner,id)=>(await query(
  `SELECT ${approvalColumns} FROM secure_access_approvals WHERE owner_id=$1 AND id=$2 AND deployment_epoch=$3`,[owner,id,epoch])).rows[0];
 const workload=async(req)=>{
  if(!enabled)return null;
  const principal=await readKey(req.get('authorization'),audience);
  if(!principal?.key_id||!principal.expires_at||principal.oauth_resource!==audience||principal.scopes?.length!==1||principal.scopes[0]!==scope)return null;
  const {rows}=await query(`SELECT g.* FROM secure_access_grants g
   JOIN chat_projects p ON p.id=g.project_id AND p.owner_id=g.owner_id AND p.archived_at IS NULL
   WHERE g.key_id=$1 AND g.owner_id=$2 AND g.deployment_epoch=$3`,[principal.key_id,principal.id,epoch]);
  return rows[0]??null;
 };
 const withWorkload=fn=>wrap(async(req,res)=>{
  const grant=await workload(req);
  if(!grant)return fail(res,401,'WORKLOAD_AUTH_REQUIRED');
  return fn(req,res,grant);
 });
 const revision=async grant=>(await query(`SELECT revision FROM external_mcp_sources
  WHERE id=$1 AND owner_id=$2 AND auth_kind IN ('bearer','oauth')
  AND tools @> jsonb_build_array(jsonb_build_object('name',$3::text))`,
  [grant.source_id,grant.owner_id,grant.operation])).rows[0]?.revision;
 const reviewOrigin=(req,res,next)=>{
  if(req.get('authorization')!==undefined)return fail(res,403,'OWNER_SESSION_REQUIRED');
  if(req.method==='GET')return next();
  const origin=req.get('origin'), expected=req.protocol+'://'+req.get('host');
  return origin===expected?next():fail(res,403,'ORIGIN_MISMATCH');
 };

 router.use(base,(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
 router.get(base+'/verification-key',(_req,res)=>signer?res.json(signer.public):fail(res,503,'SIGNER_UNAVAILABLE'));
 router.get(base+'/verification-key/:id',(req,res)=>{
  const key=signer?.public.key_id===req.params.id?signer.public:retiredKeys.get(req.params.id);
  return key?res.json(key):fail(res,404,'SIGNING_KEY_NOT_FOUND');
 });
 router.post(base+'/grants',reviewOrigin,auth,wrap(async(req,res)=>{
  const input=req.body;
  if(!json(req)||!hasFields(input,grantFields,['expires_in_seconds'])||
     !grantFields.slice(0,3).every(field=>typeof input[field]==='string'&&uuid.test(input[field]))||
     typeof input.operation!=='string'||!operation.test(input.operation))return fail(res,400,'INVALID_INPUT');
  const lifetime=input.expires_in_seconds??900;
  if(!Number.isInteger(lifetime)||lifetime<1||lifetime>3600)return fail(res,400,'INVALID_EXPIRY');
  if(!signer||!enabled)return fail(res,503,'SIGNER_UNAVAILABLE');
  const secret='fdy_'+token(), id=randomUUID();
  const {rows}=await query(`WITH issued AS (
   INSERT INTO api_keys(id,owner_id,token_hash,prefix,label,scopes,expires_at,oauth_resource)
   SELECT $1,p.owner_id,$2,$3,'Secure Access v1 workload',ARRAY[$4::text],now()+$5::integer*interval '1 second',$11
   FROM chat_projects p JOIN external_mcp_sources s ON s.owner_id=p.owner_id
   WHERE p.owner_id=$6 AND p.id=$7 AND p.archived_at IS NULL AND s.id=$9 AND s.auth_kind IN ('bearer','oauth')
    AND s.tools @> jsonb_build_array(jsonb_build_object('name',$10::text))
   RETURNING id,owner_id,expires_at
  ), bound AS (
   INSERT INTO secure_access_grants(key_id,owner_id,project_id,workload_id,source_id,operation,deployment_epoch)
   SELECT id,owner_id,$7,$8,$9,$10,$12 FROM issued RETURNING key_id
  ) SELECT id,expires_at FROM issued JOIN bound ON id=key_id`,
  [id,sha(secret),secret.slice(0,12),scope,lifetime,req.user.id,input.project_id,input.workload_id,input.source_id,input.operation,audience,epoch]);
  if(!rows[0])return fail(res,404,'OPERATION_NOT_FOUND');
  return res.status(201).json({key_id:rows[0].id,expires_at:rows[0].expires_at,secret});
 }));

 router.post(base+'/approvals',withWorkload(async(req,res,grant)=>{
  const input=req.body;
  if(!json(req)||!hasFields(input,['request_id','workflow_id','arguments'])||
     !['request_id','workflow_id'].every(k=>typeof input[k]==='string'&&uuid.test(input[k])))return fail(res,400,'INVALID_INPUT');
  const args=argumentsDigest(input.arguments);
  if(!args)return fail(res,400,'INVALID_INPUT');
  const prior=await accountApproval(grant.owner_id,input.request_id);
  if(prior){
   if(!boundTo(prior,grant))return fail(res,404,'APPROVAL_NOT_FOUND');
   if(prior.binding.workflow_id!==input.workflow_id||prior.binding.arguments_sha256!==args)return fail(res,409,'BINDING_CHANGED');
   return res.json(approvalView(prior));
  }
  const sourceRevision=await revision(grant);
  if(!sourceRevision)return fail(res,404,'OPERATION_NOT_FOUND');
  const binding={
   request_id:input.request_id,workflow_id:input.workflow_id,project_id:grant.project_id,workload_id:grant.workload_id,
   source_id:grant.source_id,operation:grant.operation,source_revision:sourceRevision,arguments_sha256:args
  };
  const bound=digest(binding);
  const result=await query(`INSERT INTO secure_access_approvals(owner_id,id,binding,binding_sha256,state,expires_at,deployment_epoch)
   VALUES($1,$2,$3,$4,'pending',now()+interval '10 minutes',$5)
   ON CONFLICT DO NOTHING RETURNING ${approvalColumns}`,[grant.owner_id,input.request_id,binding,bound,epoch]);
  const row=result.rows[0]??await accountApproval(grant.owner_id,input.request_id);
  if(!boundTo(row,grant))return fail(res,404,'APPROVAL_NOT_FOUND');
  if(row.binding_sha256!==bound)return fail(res,409,'BINDING_CHANGED');
  return res.status(result.rowCount?201:200).json(approvalView(row));
 }));

 router.get(base+'/review',reviewOrigin,auth,wrap(async(req,res)=>{
  const {rows}=await query(`SELECT ${approvalColumns} FROM secure_access_approvals
   WHERE owner_id=$1 AND deployment_epoch=$2 AND state='pending' AND expires_at>now() ORDER BY expires_at LIMIT 100`,[req.user.id,epoch]);
  return res.json({approvals:rows.map(approvalView)});
 }));
 router.post(base+'/review/:id',reviewOrigin,auth,wrap(async(req,res)=>{
  const input=req.body;
  if(!ref(req)||!json(req)||!hasFields(input,['decision','binding_sha256'])||
     !['approve','deny'].includes(input.decision)||typeof input.binding_sha256!=='string'||!fingerprint.test(input.binding_sha256))return fail(res,400,'INVALID_INPUT');
  const current=await accountApproval(req.user.id,req.params.id);
  if(!current)return fail(res,404,'APPROVAL_NOT_FOUND');
  const state=input.decision==='approve'?'approved':'denied';
  const {rows}=await query(`UPDATE secure_access_approvals
   SET state=$4,decided_by=$1,decided_at=now()
   WHERE owner_id=$1 AND id=$2 AND binding_sha256=$3 AND deployment_epoch=$5 AND state='pending' AND expires_at>now()
   RETURNING ${approvalColumns}`,[req.user.id,req.params.id,input.binding_sha256,state,epoch]);
  if(!rows[0])return fail(res,409,'APPROVAL_UNAVAILABLE');
  return res.json(approvalView(rows[0]));
 }));

 router.get(base+'/approvals/:id',withWorkload(async(req,res,grant)=>{
  if(!ref(req))return fail(res,400,'INVALID_INPUT');
  const row=await accountApproval(grant.owner_id,req.params.id);
  return boundTo(row,grant)?res.json(approvalView(row)):fail(res,404,'APPROVAL_NOT_FOUND');
 }));
 router.get(base+'/approvals/:id/execution',withWorkload(async(req,res,grant)=>{
  if(!ref(req))return fail(res,400,'INVALID_INPUT');
  const row=await accountApproval(grant.owner_id,req.params.id);
  return boundTo(row,grant)&&row.audit_id?res.json(executionView(row)):fail(res,404,'EXECUTION_NOT_FOUND');
 }));
 router.post(base+'/approvals/:id/execute',withWorkload(async(req,res,grant)=>{
  if(!ref(req)||!json(req)||!hasFields(req.body,['arguments']))return fail(res,400,'INVALID_INPUT');
  const args=argumentsDigest(req.body.arguments);
  if(!args)return fail(res,400,'INVALID_INPUT');
  const row=await accountApproval(grant.owner_id,req.params.id);
  if(!boundTo(row,grant))return fail(res,404,'APPROVAL_NOT_FOUND');
  if(row.binding.arguments_sha256!==args)return fail(res,409,'BINDING_CHANGED');
  if(row.audit_id)return res.status(row.envelope?200:202).json(executionView(row));
  if(!signer||!enabled)return fail(res,503,'SIGNER_UNAVAILABLE');
  if(row.state!=='approved'||row.expired)return fail(res,409,'APPROVAL_UNAVAILABLE');
  const boundRevision=row.binding.source_revision;
  if(await revision(grant)!==boundRevision)return fail(res,409,'BINDING_CHANGED');
  const auditId=randomUUID(),{owner_id:owner,source_id:source,key_id:key,operation:tool}=grant;
  const claimed=await query(`WITH claimed AS (
   UPDATE secure_access_approvals SET state='consumed',audit_id=$4
   WHERE owner_id=$1 AND id=$2 AND binding_sha256=$3 AND deployment_epoch=$9 AND state='approved' AND expires_at>now()
   RETURNING audit_id
  ) INSERT INTO external_access_events(id,owner_id,source_id,key_id,operation,source_revision,event,state)
    SELECT audit_id,$1,$5,$6,$7,$8,'execute','started' FROM claimed RETURNING id`,
   [owner,row.id,row.binding_sha256,auditId,source,key,tool,boundRevision,epoch]);
  if(!claimed.rowCount){
   const current=await accountApproval(owner,row.id);
   if(current?.audit_id)return res.status(current.envelope?200:202).json(executionView(current));
   return fail(res,409,'APPROVAL_UNAVAILABLE');
  }
  let remote,state='outcome_unknown',verification='no_provider_result',dispatched=false,dispatchDenied=false;
  const beforeToolDispatch=async(params)=>{
   if(dispatched||params?.name!==tool||argumentsDigest(params?.arguments)!==args){dispatchDenied=true;return false}
   const current=await workload(req);
   if(current?.key_id!==key||grantFields.some(field=>current[field]!==grant[field])){dispatchDenied=true;return false}
   const result=await query(`UPDATE secure_access_approvals a SET dispatched_at=now()
    WHERE a.owner_id=$1 AND a.id=$2 AND a.audit_id=$3 AND a.dispatched_at IS NULL AND a.expires_at>now() AND a.deployment_epoch=$6
     AND EXISTS (SELECT 1 FROM secure_access_grants g JOIN api_keys k ON k.id=g.key_id AND k.owner_id=g.owner_id
      JOIN chat_projects p ON p.id=g.project_id AND p.owner_id=g.owner_id
      JOIN external_mcp_sources s ON s.id=g.source_id AND s.owner_id=g.owner_id
      WHERE g.owner_id=$1 AND g.key_id=$4 AND g.deployment_epoch=$6 AND p.archived_at IS NULL AND k.revoked_at IS NULL AND k.expires_at>now()
       AND s.revision=$5 AND (s.auth_kind='bearer' OR (s.auth_kind='oauth' AND EXISTS (
         SELECT 1 FROM oauth_connections c WHERE c.account_id=s.owner_id AND c.provider=s.provider))))
    RETURNING a.id`,[owner,row.id,auditId,key,boundRevision,epoch]);
   dispatched=result.rowCount===1;
   dispatchDenied=!dispatched;
   return dispatched;
  };
  try{
   remote=await open(owner,'external:'+source,AbortSignal.timeout(30000),{
    expectedRevision:boundRevision,authorizedTool:tool,beforeToolDispatch
   });
   const observed=await remote.run(tool,req.body.arguments);
   if(dispatched&&typeof observed.verified==='boolean'&&observed.verification==='remote_mcp_result_not_independent_outcome'){
    state=observed.verified?'provider_success':'provider_error';
    verification='authenticated_mcp_response';
   }
  }catch{
   if(!dispatched&&dispatchDenied)state='denied';
  }finally{if(remote)await remote.close().catch(()=>{})}
  const signed=signer.envelope({
   version:'foundry.secure-access.receipt.v1',binding:row.binding,binding_sha256:row.binding_sha256,audit_id:auditId,
   state,verification,observed_at:new Date().toISOString()
  });
  await query(`WITH completed AS (
   UPDATE external_access_events SET state=$4,completed_at=now() WHERE id=$3 AND owner_id=$1 RETURNING id
  ) UPDATE secure_access_approvals SET envelope=$5 WHERE owner_id=$1 AND id=$2 AND audit_id IN(SELECT id FROM completed)`,
  [owner,row.id,auditId,state,signed]);
  return res.json(signed);
 }));
 return router;
}
