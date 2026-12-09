import {randomUUID} from 'node:crypto';
import {q} from './db.mjs';
import {safeRequest,validatedTarget,sha} from './security.mjs';
import {decryptUpstreamKey} from './upstream.mjs';
import {outboundProvider,outboundWriteAllowed,outboundAccessToken} from './oauth.mjs';
import {managedParamSchema} from './managed-json-schema.mjs';
import {explicitScope,writeScope} from './agent-access.mjs';
import {resourceWriteMode,prepareResourceBody,deploymentReadback,verifyDeploymentReadback} from './provider-actions.mjs';
import {definitionHash} from './owner-passport.mjs';
import {resourcePath,resolveResourcePath} from './resource-path.mjs';
const primitive=v=>v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v));
const pointerOk=s=>typeof s==='string'&&/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(s)&&s.length<=250;
function pointer(data,path){return path.slice(1).split('/').reduce((v,k)=>v!==null&&typeof v==='object'&&Object.hasOwn(v,k)?v[k]:undefined,data);}
const RESEND_SEND_URL='https://api.resend.com/emails';
const emailId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const resendParams=['from','to','subject','text'];
export function resendReceiptReadback(writeBody,body){
 const sent=JSON.parse(writeBody);
 if(typeof sent.id!=='string'||!emailId.test(sent.id))throw Error('INVALID_RESEND_EMAIL_ID');
 return {id:sent.id,url:RESEND_SEND_URL+'/'+sent.id,expected:body.subject};
}
export function verifyResendReceipt(readBody,expected,body){
 const got=JSON.parse(readBody);
 if(got.id!==expected.id||got.subject!==expected.expected||!Array.isArray(got.to)||got.to.length!==1||got.to[0].toLowerCase()!==body.to[0].toLowerCase())throw Error('READBACK_MISMATCH');
 return {id:got.id,last_event:typeof got.last_event==='string'?got.last_event.slice(0,60):null};
}
export function writeDefinition(tool){
 const p=tool.write_policy,params=tool.params;
 if(!['POST','PUT','PATCH','DELETE'].includes(tool.method)||!p||!['internal_write','external_write'].includes(p.side_effect)||p.idempotency!=='required'||!pointerOk(p.readback_pointer)||!Array.isArray(params)||params.length>18)throw Error('INVALID_WRITE_POLICY');
 const resend=p.readback_mode==='resend_email';
 if(resend&&(tool.method!=='POST'||tool.url!==RESEND_SEND_URL||p.readback_url!==RESEND_SEND_URL||p.readback_pointer!=='/subject'||p.expected_arg!=='subject'||p.side_effect!=='external_write'||params.length!==4||!resendParams.every(n=>params.some(x=>x.name===n&&x.type==='string'&&x.required))))throw Error('INVALID_RESEND_WRITE_POLICY');
 const target=validatedTarget(tool.url),read=validatedTarget(p.readback_url);
 const resourceMode=resourceWriteMode(tool,target,read);
 // A DELETE must have an independent positive state readback, not a read of the deleted resource.
 if(tool.method==='DELETE'&&target.href===read.href)throw Error('DELETE_REQUIRES_DISTINCT_READBACK');
 if(target.hostname!==read.hostname||target.search||(!resourceMode&&read.search))throw Error('WRITE_TARGET_AND_READBACK_MUST_BE_FIXED_SAME_HOST');
 const targetVars=resourcePath(tool.url).vars,readVars=resourceMode?[]:resourcePath(p.readback_url).vars;
 if((resend||resourceMode)&&(targetVars.length||readVars.length))throw Error('INVALID_RESOURCE_ACTION_POLICY');
 if(targetVars.length!==readVars.length||targetVars.some(n=>!readVars.includes(n)))throw Error('WRITE_READBACK_RESOURCE_MISMATCH');
 const names=new Set();
 for(const x of params){
  if(!x||!(/^[a-zA-Z_][\w-]{0,63}$/.test(x.name||''))||['__proto__','constructor','prototype','request_id'].includes(x.name)||names.has(x.name)||!['body','path'].includes(x.in)||!['string','integer','number','boolean','object','array'].includes(x.type)||typeof x.required!=='boolean')throw Error('INVALID_WRITE_BODY_SCHEMA');
  managedParamSchema(x);
  if(x.in==='path'&&(!x.required||!['string','integer'].includes(x.type)||!targetVars.includes(x.name)))throw Error('INVALID_WRITE_RESOURCE_PARAMETER');
  if((resend||resourceMode)&&x.schema!==undefined)throw Error('INVALID_RESOURCE_ACTION_POLICY');
  names.add(x.name);
 }
 if(targetVars.some(n=>!params.some(x=>x.name===n&&x.in==='path')))throw Error('MISSING_WRITE_RESOURCE_PARAMETER');
 const byArg=typeof p.expected_arg==='string';
 if(byArg===Object.hasOwn(p,'expected_value')||(byArg&&!params.some(x=>x.name===p.expected_arg&&x.in==='body'&&x.required&&['string','integer','number','boolean'].includes(x.type)))||(!byArg&&!primitive(p.expected_value)))throw Error('INVALID_WRITE_READBACK_EXPECTATION');
 if(Object.keys(p).some(k=>!['side_effect','idempotency','readback_url','readback_pointer','expected_arg','expected_value',...((resend||resourceMode)?['readback_mode']:[])].includes(k)))throw Error('UNKNOWN_WRITE_POLICY_FIELD');
 return {target:target.href,readback:read.href};
}
export function writeInput(tool,args){
 const {target,readback}=writeDefinition(tool);
 if(!args||typeof args!=='object'||Array.isArray(args)||typeof args.request_id!=='string'||! /^[A-Za-z0-9_-]{12,100}$/.test(args.request_id))throw Error('IDEMPOTENCY_REQUEST_ID_REQUIRED');
 const body={},pathArgs={};const names=new Set(tool.params.map(p=>p.name));
 if(Object.keys(args).some(k=>k!=='request_id'&&!names.has(k)))throw Error('UNDECLARED_WRITE_ARGUMENT');
 for(const p of tool.params){
  const v=args[p.name];
  if(v===undefined){if(p.required)throw Error('MISSING_WRITE_ARGUMENT');continue;}
  const parsed=managedParamSchema(p).safeParse(v);if(!parsed.success)throw Error('INVALID_WRITE_ARGUMENT_TYPE');
  if(p.in==='path')pathArgs[p.name]=parsed.data;else body[p.name]=parsed.data;
 }
 if(tool.write_policy.readback_mode==='resend_email'){
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(body.to)||!body.from.trim()||/[\r\n]/.test(body.from)||!body.subject.trim()||/[\r\n]/.test(body.subject)||!body.text.trim())throw Error('INVALID_RESEND_EMAIL_INPUT');
  body.to=[body.to];
 }
 if(Buffer.byteLength(JSON.stringify(body),'utf8')>32768)throw Error('WRITE_BODY_TOO_LARGE');
 const expected=tool.write_policy.expected_arg?body[tool.write_policy.expected_arg]:tool.write_policy.expected_value;
 const resolvedTarget=resolveResourcePath(target,pathArgs),resolvedReadback=tool.write_policy.readback_mode?readback:resolveResourcePath(readback,pathArgs);
 if(tool.method==='DELETE'&&resolvedTarget===resolvedReadback)throw Error('DELETE_REQUIRES_DISTINCT_READBACK');
 return {target:resolvedTarget,readback:resolvedReadback,body:prepareResourceBody(tool.write_policy.readback_mode,body),expected,requestId:args.request_id};
}
export function writeAllowed(server,tool,principal){return server.visibility==='private'&&principal?.id===server.owner_id&&explicitScope(principal,writeScope(server.id,tool.name));}
export async function executeManagedWrite(server,tool,args,principal,{query=q,request=safeRequest,accessToken=outboundAccessToken}={}){
 if(!writeAllowed(server,tool,principal))throw Error('MCP_WRITE_SCOPE_REQUIRED');
 const data=writeInput(tool,args);
 const binding=(await query('SELECT hostname,token_cipher,auth_scheme FROM server_upstream_keys WHERE server_id=$1',[server.id])).rows[0];
 const oauth=(await query('SELECT provider FROM server_oauth_bindings WHERE server_id=$1',[server.id])).rows[0];
 if(oauth&&binding)throw Error('CONFLICTING_UPSTREAM_AUTH');
 let auth;
 if(oauth){
  const cfg=outboundProvider(oauth.provider);
  if(!cfg||!outboundWriteAllowed(oauth.provider,tool,cfg.scope))throw Error('OAUTH_UPSTREAM_WRITE_SCOPE_REQUIRED');
  const token=await accessToken(server.owner_id,oauth.provider,cfg.writeScopes);
  auth={authorization:'Bearer '+token,authorizedHost:cfg.apiHost};
 }else{
  const n8n=tool.write_policy.readback_mode==='n8n_workflow_state';
  if((binding?.auth_scheme||'bearer')!==(n8n?'n8n-api-key':'bearer'))throw Error('WRITE_UPSTREAM_AUTH_SCHEME_NOT_SUPPORTED');
  if(!binding||new URL(data.target).hostname!==binding.hostname||new URL(data.readback).hostname!==binding.hostname)throw Error('WRITE_UPSTREAM_CREDENTIAL_REQUIRED');
  auth={authorization:'Bearer '+decryptUpstreamKey(binding.token_cipher,server.id,binding.hostname),authorizedHost:binding.hostname,...(n8n?{authScheme:'n8n-api-key'}:{})};
 }
 const fingerprint=sha(JSON.stringify([tool.method,data.target,data.readback,tool.write_policy,tool.params,data.body]));
 const receiptId=randomUUID(),idempotencyKey=sha(server.id+':'+tool.name+':'+data.requestId);
 // Durable at-most-one dispatch: an uncertain external mutation is not retried.
 const claim=await query("INSERT INTO managed_write_receipts(server_id,tool_name,request_id,request_hash,receipt_id,state) VALUES($1,$2,$3,$4,$5,'started') ON CONFLICT DO NOTHING RETURNING receipt_id",[server.id,tool.name,data.requestId,fingerprint,receiptId]);
 if(!claim.rowCount){
  const old=(await query('SELECT request_hash,state,receipt,receipt_id FROM managed_write_receipts WHERE server_id=$1 AND tool_name=$2 AND request_id=$3',[server.id,tool.name,data.requestId])).rows[0];
  if(!old||old.request_hash!==fingerprint)throw Error('IDEMPOTENCY_PAYLOAD_CONFLICT');
  if(old.state==='verified')return {...old.receipt,replayed:true};
  return {receipt_id:old.receipt_id,state:'outcome_unknown',verified:false,replayed:true};
 }
 const receipt={schema:'foundry.managed-write-receipt.v2',definition_hash:definitionHash(tool),published_revision:server.published_revision??null,auth_binding:oauth?'oauth':'upstream_key',receipt_id:receiptId,state:'outcome_unknown',verified:false,side_effect:tool.write_policy.side_effect,request_id:data.requestId};
 try{
  const write=await request(data.target,{...auth,method:tool.method,body:data.body,idempotencyKey});
  receipt.write_status=write.status;
  let value;
  if(tool.write_policy.readback_mode==='resend_email'){
   const observed=resendReceiptReadback(write.body,data.body);receipt.provider_resource_id=observed.id;
   await query("UPDATE managed_write_receipts SET receipt=$2,updated_at=now() WHERE receipt_id=$1",[receiptId,JSON.stringify(receipt)]);
   const read=await request(observed.url,{...auth,method:'GET'});receipt.readback_status=read.status;
   const verified=verifyResendReceipt(read.body,observed,data.body);receipt.provider_last_event=verified.last_event;receipt.delivery_confirmed=verified.last_event==='delivered';value=verified.id;
  }else if(tool.write_policy.readback_mode==='cloudflare_deployment'){
   const observed=deploymentReadback(write.body,data.target);receipt.provider_resource_id=observed.id;
   await query("UPDATE managed_write_receipts SET receipt=$2,updated_at=now() WHERE receipt_id=$1",[receiptId,JSON.stringify(receipt)]);
   const read=await request(observed.url,{...auth,method:'GET'});receipt.readback_status=read.status;
   value=verifyDeploymentReadback(read.body,observed.id,data.expected);
  }else{
   const read=await request(data.readback,{...auth,method:'GET'});receipt.readback_status=read.status;
   value=pointer(JSON.parse(read.body),tool.write_policy.readback_pointer);
   if(!primitive(value)||typeof value!==typeof data.expected||value!==data.expected)throw Error('READBACK_MISMATCH');
  }
  receipt.state='verified';receipt.verified=true;receipt.readback_hash=sha(JSON.stringify(value));receipt.upstream_response_hash=sha(write.body);
  await query("UPDATE managed_write_receipts SET state='verified',receipt=$2,updated_at=now() WHERE receipt_id=$1",[receiptId,JSON.stringify(receipt)]);
  return receipt;
 }catch{
  receipt.state='outcome_unknown';receipt.verified=false;
  await query("UPDATE managed_write_receipts SET state='unknown',receipt=$2,updated_at=now() WHERE receipt_id=$1",[receiptId,JSON.stringify(receipt)]).catch(()=>{});
  return receipt;
 }
}
