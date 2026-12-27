import express from 'express';
import {randomUUID} from 'node:crypto';
import {q} from './db.mjs';
import {explicitScope, externalOperationScope} from './agent-access.mjs';
import {openExternalSource} from './external-mcp.mjs';


const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const toolName = /^[A-Za-z0-9_-]{1,64}$/;
const root = '/api/external-mcp/:id/operations/:operation';
const receiptColumns = 'id,source_id,operation,source_revision,state,created_at,completed_at';

export async function ownedExternalOperation(owner, source, operation, query=q) {
 const {rows} = await query(
  `SELECT revision,auth_kind FROM external_mcp_sources
    WHERE id=$1 AND owner_id=$2 AND tools @> jsonb_build_array(jsonb_build_object('name',$3::text))`,
  [source,owner,operation]);
 return rows[0] ?? null;
}

export function externalAccessRouter({readKey, query=q, open=openExternalSource}) {
 const router = express.Router();
 const deny = (res,status,error) => res.status(status).json({error});
 const verify = async (req,res,next) => {
  res.set('Cache-Control','no-store');
  try {
   const {id,operation} = req.params;
   if(!uuid.test(id) || !toolName.test(operation)) return deny(res,400,'INVALID_OPERATION_REFERENCE');
   const principal = await readKey(req.get('authorization'));
   if(!principal) return deny(res,401,'AGENT_AUTH_REQUIRED');
   if(!principal.key_id || !principal.expires_at || !explicitScope(principal,externalOperationScope(id,operation))) {
    return deny(res,403,'EXTERNAL_OPERATION_SCOPE_REQUIRED');
   }
   req.externalPrincipal = principal;
   next();
  } catch {
   return deny(res,503,'EXTERNAL_ACCESS_UNAVAILABLE');
  }
 };
 router.get(root,verify,async(req,res)=>{
  try {
   const {id,operation} = req.params;
   const source = await ownedExternalOperation(req.externalPrincipal.id,id,operation,query);
   if(!source) return deny(res,404,'EXTERNAL_OPERATION_NOT_FOUND');
   return res.json({source_id:id,operation,source_revision:source.revision,auth_kind:source.auth_kind,registered:true});
  } catch {
   return deny(res,503,'EXTERNAL_ACCESS_UNAVAILABLE');
  }
 });
 router.post(root,verify,async(req,res)=>{
  let remote;
  try {
   const args = req.body?.arguments;
   if(!req.is('application/json') || Object.keys(req.body??{}).length!==1 ||
      !args || typeof args!=='object' || Array.isArray(args) || Buffer.byteLength(JSON.stringify(args))>30000) {
    return deny(res,400,'INVALID_TOOL_ARGUMENTS');
   }
   const {id,operation} = req.params;
   const principal = req.externalPrincipal;
   const source = await ownedExternalOperation(principal.id,id,operation,query);
   if(!source) return deny(res,404,'EXTERNAL_OPERATION_NOT_FOUND');
   const receiptId = randomUUID();
   await query(
    `INSERT INTO external_access_events(id,owner_id,source_id,key_id,operation,source_revision,event,state)
      VALUES($1,$2,$3,$4,$5,$6,'execute','started')`,
    [receiptId,principal.id,id,principal.key_id,operation,source.revision]);
   let state = 'outcome_unknown';
   try {
    remote = await open(principal.id,'external:'+id,AbortSignal.timeout(30000),{expectedRevision:source.revision,authorizedTool:operation});
    const current = await readKey(req.get('authorization'));
    if(current?.key_id!==principal.key_id || !explicitScope(current,externalOperationScope(id,operation))) {
     state = 'denied';
    } else {
     const report = await remote.run(operation,args);
     state = report.verified ? 'provider_success' : 'provider_error';
    }
   } catch {
    // Provider errors may contain credentials, arguments or URLs. Keep only receipt state.
   }
   const {rows} = await query(
    `UPDATE external_access_events SET state=$2,completed_at=now() WHERE id=$1 RETURNING ${receiptColumns}`,
    [receiptId,state]);
   return res.status(state==='provider_success' ? 200 : state==='denied' ? 403 : 502).json({receipt:rows[0]});
  } catch {
   return deny(res,503,'EXTERNAL_ACCESS_UNAVAILABLE');
  } finally {
   if(remote) await remote.close().catch(()=>{});
  }
 });
 router.get(root+'/receipts/:receipt',verify,async(req,res)=>{
  try {
   const {id,operation,receipt} = req.params;
   if(!uuid.test(receipt)) return deny(res,400,'INVALID_RECEIPT_REFERENCE');
   const {id:owner,key_id:key} = req.externalPrincipal;
   const {rows} = await query(
    `SELECT ${receiptColumns} FROM external_access_events
      WHERE id=$1 AND owner_id=$2 AND key_id=$3 AND source_id=$4 AND operation=$5 AND event='execute'`,
    [receipt,owner,key,id,operation]);
   if(!rows[0]) return deny(res,404,'EXTERNAL_RECEIPT_NOT_FOUND');
   return res.json({receipt:rows[0]});
  } catch {
   return deny(res,503,'EXTERNAL_ACCESS_UNAVAILABLE');
  }
 });
 return router;
}
