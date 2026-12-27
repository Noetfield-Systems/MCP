import {createHash,createPublicKey,verify} from 'node:crypto';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fingerprint=/^[a-f0-9]{64}$/;
const hash=value=>createHash('sha256').update(value).digest('hex');

function canonical(value,depth=0){
 if(depth>48)throw Error('INVALID_SECURE_ACCESS_INPUT');
 if(typeof value==='string'&&!value.isWellFormed())throw Error('INVALID_SECURE_ACCESS_INPUT');
 if(typeof value==='number'&&(!Number.isFinite(value)||(Number.isInteger(value)&&!Number.isSafeInteger(value))))throw Error('INVALID_SECURE_ACCESS_INPUT');
 if(Array.isArray(value))return '['+value.map(item=>canonical(item,depth+1)).join(',')+']';
 if(value&&typeof value==='object'){
  return '{'+Object.keys(value).sort().map(key=>canonical(key,depth+1)+':'+canonical(value[key],depth+1)).join(',')+'}';
 }
 if(value!==null&&!['string','boolean','number'].includes(typeof value))throw Error('INVALID_SECURE_ACCESS_INPUT');
 return JSON.stringify(value);
}

export function verifySecureAccessReceipt(envelope,publicKey,pinnedKeys,expectedBinding,args){
 const {receipt,key_id:keyId,signature}=envelope??{};
 if(!pinnedKeys.includes(keyId)||!fingerprint.test(keyId)||publicKey?.key_id!==keyId||
    !/^[A-Za-z0-9_-]{59}$/.test(publicKey.public_key)||!/^[A-Za-z0-9_-]{86}$/.test(signature))throw Error('UNTRUSTED_RECEIPT');
 const der=Buffer.from(publicKey.public_key,'base64url');
 const key=createPublicKey({key:der,format:'der',type:'spki'});
 const expected={...expectedBinding,arguments_sha256:hash(canonical(args))};
 const scoped=receipt?.version==='foundry.secure-access.receipt.v1'&&uuid.test(receipt.audit_id)&&
  receipt.binding_sha256===hash(canonical(expected))&&canonical(receipt.binding)===canonical(expected);
 const observed=['provider_success','provider_error'].includes(receipt?.state);
 const validState=observed||['outcome_unknown','denied'].includes(receipt?.state);
 if(!scoped||!validState||receipt.verification!==(observed?'authenticated_mcp_response':'no_provider_result')||
    key.asymmetricKeyType!=='ed25519'||hash(der)!==keyId||
    !verify(null,Buffer.from(canonical(receipt)),key,Buffer.from(signature,'base64url')))throw Error('UNTRUSTED_RECEIPT');
 return receipt;
}

// Instantiate inside the authorized execution host. Pass only status and verified
// observations out of that host. The caller pins the trusted origin and key IDs.
export function secureAccessClient({origin,workloadKey,pinnedKeys,fetcher=fetch}){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
    typeof workloadKey!=='string'||!/^fdy_[A-Za-z0-9_-]+$/.test(workloadKey)||!Array.isArray(pinnedKeys)||!pinnedKeys.length||
    !pinnedKeys.every(key=>fingerprint.test(key)))throw Error('SECURE_ACCESS_CONFIG_REQUIRED');
 const trustedKeys=[...pinnedKeys];
 async function request(path,body,authenticated=true){
  try{
   const response=await fetcher(url.origin+'/api/secure-access/v1'+path,{
    method:body===undefined?'GET':'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000),
    headers:{...(authenticated?{Authorization:'Bearer '+workloadKey}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:canonical(body)
   });
   const content=await response.text();
   if(!response.ok||Buffer.byteLength(content)>128000)throw Error('SECURE_ACCESS_REQUEST_FAILED');
   return JSON.parse(content);
  }catch{throw Error('SECURE_ACCESS_REQUEST_FAILED')}
 }
 const approvalPath=id=>{
  if(typeof id!=='string'||!uuid.test(id))throw Error('INVALID_APPROVAL_REFERENCE');
  return '/approvals/'+id;
 };
 async function observation(path,binding,args,body){
  const result=await request(path,body);
  if(result.state==='outcome_unknown'&&uuid.test(result.audit_id))return {state:result.state,audit_id:result.audit_id};
  if(typeof result.key_id!=='string'||!trustedKeys.includes(result.key_id))throw Error('UNTRUSTED_RECEIPT');
  const key=await request('/verification-key/'+result.key_id,undefined,false);
  return verifySecureAccessReceipt(result,key,trustedKeys,binding,args);
 }
 return {
  reviewUrl:url.origin+'/launch#secure-access-review',
  requestApproval:payload=>request('/approvals',payload),
  approval:id=>request(approvalPath(id)),
  execute:(binding,args)=>observation(approvalPath(binding.request_id)+'/execute',binding,args,{arguments:args}),
  receipt:(binding,args)=>observation(approvalPath(binding.request_id)+'/execution',binding,args)
 };
}
