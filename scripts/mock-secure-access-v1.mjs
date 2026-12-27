import {createServer} from 'node:http';
import {createHash,generateKeyPairSync,randomUUID,sign} from 'node:crypto';

const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const spki=publicKey.export({type:'spki',format:'der'});
const digest=value=>createHash('sha256').update(value).digest('hex');
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':
 value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
const keyId=digest(spki), project=randomUUID(), workload=randomUUID(), source=randomUUID();
const owner='Bearer fixture-owner',agent='Bearer fixture-workload',records=new Map(),executions=new Map();
const prefix='/api/secure-access/v1';
const server=createServer(async(req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 const denied=(status,error)=>send(status,{error});
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  const method=req.method;
  if(path===prefix+'/verification-key'&&method==='GET')return send(200,{key_id:keyId,public_key:spki.toString('base64url')});
  if(!path.startsWith(prefix+'/'))return denied(404,'NOT_FOUND');
  const [,route,id,action]=path.slice(prefix.length).split('/');
  const operator=route==='grants'||route==='review';
  if(req.headers.authorization!==(operator?owner:agent))return denied(401,'AUTH_REQUIRED');
  const active=records.get(id);
  let input;
  if(method==='POST'){
   let raw='';
   for await(const chunk of req){raw+=chunk;if(raw.length>30000)return denied(413,'REQUEST_TOO_LARGE')}
   input=JSON.parse(raw);
  }
  if(route==='grants'&&method==='POST'){
   if(input.project_id!==project||input.workload_id!==workload||input.source_id!==source||input.operation!=='fixture_read')return denied(404,'OPERATION_NOT_FOUND');
   return send(201,{secret:'fixture-workload',expires_at:new Date(Date.now()+900000).toISOString()});
  }
  if(route==='approvals'&&!id&&method==='POST'){
   const {request_id,workflow_id,arguments:args}=input;
   if(!request_id||!workflow_id||!args||typeof args!=='object'||Array.isArray(args))return denied(400,'INVALID_INPUT');
   const binding={request_id,workflow_id,arguments_sha256:digest(canonical(args)),project_id:project,workload_id:workload,
    source_id:source,operation:'fixture_read',source_revision:1};
   const fingerprint=digest(canonical(binding));
   const current=records.get(request_id);
   if(current)return current.binding_sha256===fingerprint?send(200,current):denied(409,'BINDING_CHANGED');
   const record={binding,binding_sha256:fingerprint,state:'pending',expires_at:new Date(Date.now()+600000).toISOString()};
   records.set(request_id,record);
   return send(201,record);
  }
  if(route==='review'&&!id&&method==='GET')return send(200,{approvals:[...records.values()].filter(row=>row.state==='pending')});
  if(!active)return denied(404,'APPROVAL_NOT_FOUND');
  if(['pending','approved'].includes(active.state)&&Date.parse(active.expires_at)<=Date.now())active.state='expired';
  if(route==='review'&&method==='POST'&&!action){
   if(active.state!=='pending'||input.binding_sha256!==active.binding_sha256||!['approve','deny'].includes(input.decision))return denied(409,'APPROVAL_UNAVAILABLE');
   active.state=input.decision==='approve'?'approved':'denied';
   return send(200,active);
  }
  if(route==='approvals'&&method==='GET'&&!action)return send(200,active);
  if(route==='approvals'&&method==='GET'&&action==='execution')return executions.has(id)?send(200,executions.get(id)):denied(404,'EXECUTION_NOT_FOUND');
  if(route==='approvals'&&method==='POST'&&action==='execute'){
   if(!input.arguments||active.binding.arguments_sha256!==digest(canonical(input.arguments)))return denied(409,'BINDING_CHANGED');
   if(executions.has(id))return send(200,executions.get(id));
   if(active.state!=='approved')return denied(409,'APPROVAL_UNAVAILABLE');
   active.state='consumed';
   const receipt={version:'foundry.secure-access.receipt.v1',binding:active.binding,binding_sha256:active.binding_sha256,
    audit_id:randomUUID(),state:'outcome_unknown',verification:'no_provider_result',observed_at:new Date().toISOString()};
   const signed={receipt,key_id:keyId,signature:sign(null,Buffer.from(canonical(receipt)),privateKey).toString('base64url')};
   executions.set(id,signed);
   return send(200,signed);
  }
  return denied(404,'NOT_FOUND');
 }catch{return denied(400,'INVALID_INPUT')}
});
server.listen(Number(process.env.SECURE_ACCESS_MOCK_PORT??0),'127.0.0.1',()=>{
 console.log(JSON.stringify({origin:'http://127.0.0.1:'+server.address().port,project_id:project,workload_id:workload,
  source_id:source,operation:'fixture_read',fixture_operator:'fixture-owner',fixture_workload:'fixture-workload'}));
});
