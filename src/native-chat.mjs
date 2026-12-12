import express from 'express';
import {randomUUID} from 'node:crypto';
import {q,requireAuth} from './db.mjs';
import {planContract,reviewNativePlan} from './native-plan-review.mjs';
import {augmentChat,validChatSource} from './chat-tools.mjs';
import {MANAGED_MODEL,MANAGED_ENDPOINT,managedCredential,createManagedTransport,managedLane,managedRoutes,managedStatus,managedQuota,managedLimitResponse,reserveManagedTurn,managedContextAllowed,observeManagedProvider,classifyManagedProviderStatus} from './managed-inference.mjs';
import {validId,workspaceContext} from './workspace-assets.mjs';
import {upstreamEncryptionReady,encryptUpstreamKey,decryptUpstreamKey,allowedBearer} from './upstream.mjs';

export const PROVIDERS=Object.freeze({
 openai:'https://api.openai.com/v1/chat/completions',
 deepseek:'https://api.deepseek.com/chat/completions',
 openrouter:'https://openrouter.ai/api/v1/chat/completions',
 huggingface:'https://router.huggingface.co/v1/chat/completions'
});
const MODEL_URLS=Object.freeze({openai:'https://api.openai.com/v1/models',deepseek:'https://api.deepseek.com/models',openrouter:'https://openrouter.ai/api/v1/models',huggingface:'https://router.huggingface.co/v1/models'});
const validProvider=p=>typeof p==='string'&&Object.hasOwn(PROVIDERS,p);
const keyContext=owner=>'chat:'+owner;
export function sealProviderKey(key,owner,provider){if(!validProvider(provider)||!allowedBearer(key)||key.length>512)throw Error('INVALID_PROVIDER_KEY');return encryptUpstreamKey(key,keyContext(owner),provider)}
export function openProviderKey(cipher,owner,provider){if(!validProvider(provider))throw Error('INVALID_PROVIDER');return decryptUpstreamKey(cipher,keyContext(owner),provider)}
export async function storedKey(owner,provider){
 if(!upstreamEncryptionReady())throw Error('PROVIDER_ENCRYPTION_NOT_CONFIGURED');
 const {rows}=await q('SELECT token_cipher FROM chat_provider_connections WHERE owner_id=$1 AND provider=$2',[owner,provider]);
 if(!rows.length)throw Error('PROVIDER_CONNECTION_REQUIRED');
 return openProviderKey(rows[0].token_cipher,owner,provider);
}
export function modelCatalog(payload){
 if(!Array.isArray(payload?.data))throw Error('INVALID_MODEL_CATALOG');
 return payload.data.filter(x=>typeof x?.id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(x.id)).slice(0,3000).map(x=>({id:x.id,name:typeof x.name==='string'?x.name.slice(0,200):x.id,context_length:Number.isSafeInteger(x.context_length)?x.context_length:null,input_modalities:Array.isArray(x.architecture?.input_modalities)?x.architecture.input_modalities.filter(v=>typeof v==='string').slice(0,10):null,output_modalities:Array.isArray(x.architecture?.output_modalities)?x.architecture.output_modalities.filter(v=>typeof v==='string').slice(0,10):null,tool_calling:Array.isArray(x.supported_parameters)?x.supported_parameters.includes('tools'):null}));
}
async function fetchCatalog(provider,key){
 const res=await fetch(MODEL_URLS[provider],{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok){await res.body?.cancel();throw Error('PROVIDER_HTTP_'+res.status)}
 if(!res.body)throw Error('EMPTY_MODEL_CATALOG');
 const reader=res.body.getReader();let size=0,parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024)throw Error('MODEL_CATALOG_TOO_LARGE');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return modelCatalog(JSON.parse(Buffer.concat(parts).toString('utf8')));
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(res,status,error)=>res.status(status).json({error});
export function validateTurn(body){
 const {provider,model,key,prompt,source,mode='chat'}=body||{};
 if(!['chat','plan'].includes(mode))throw Error('INVALID_CHAT_MODE');
 if(!validChatSource(source))throw Error('INVALID_TOOL_SOURCE');
 if((provider==='managed'&&Array.isArray(source))||(provider!=='managed'&&!Object.hasOwn(PROVIDERS,provider))||(provider==='managed'&&(model!==MANAGED_MODEL||key!==undefined))||typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(model)||(key!==undefined&&(typeof key!=='string'||key.length<8||key.length>512||!/^[!-~]+$/.test(key)))||typeof prompt!=='string'||!prompt.trim()||prompt.length>12000)throw Error('INVALID_CHAT_INPUT');
 return {provider,model,key,prompt:prompt.trim(),source,...(mode==='plan'?{mode}:{})};
}
export function planningMessages(messages,mode){
 if(mode!=='plan')return messages;
 return [{role:'system',content:'PLAN MODE: Investigate selected authorized sources and existing project knowledge before proposing changes. Produce a concise reviewable Markdown plan: objective and measurable outcome; observed evidence and exact source references; missing facts or assumptions; ordered steps with dependencies, parallelizable work, implementation targets and verification criteria. Reuse existing systems and preserve completed work. If evidence is missing, label it; do not fabricate observations, claim execution, or issue permissions. Do not ask routine questions when a reasonable stated assumption suffices. This is a planning candidate, not an executed workflow. '+planContract},...messages];
}
export async function* providerEvents(stream){
 const reader=stream.getReader(),decoder=new TextDecoder();
 let buf='',done=false;
 try{
  while(true){
   const item=await reader.read();
   buf+=item.done?decoder.decode():decoder.decode(item.value,{stream:true});
   let n;
   while((n=buf.indexOf('\n'))>=0){
    const line=buf.slice(0,n).trimEnd();buf=buf.slice(n+1);
    if(!line.startsWith('data:'))continue;
    const data=line.slice(5).trim();
    if(data==='[DONE]'){done=true;return;}
    if(!data)continue;
    const parsed=JSON.parse(data);
    if(parsed.error)throw Error('PROVIDER_STREAM_ERROR');
    yield parsed;
   }
   if(buf.length>262144)throw Error('PROVIDER_EVENT_TOO_LARGE');
   if(item.done)break;
  }
  if(!done)throw Error('PROVIDER_STREAM_INTERRUPTED');
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export const NATIVE_CHAT_SCHEMA_SQL=`CREATE TABLE IF NOT EXISTS chat_conversations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 title text NOT NULL DEFAULT 'New conversation', messages jsonb NOT NULL DEFAULT '[]'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now(), run_id uuid, running_until timestamptz
 ); CREATE TABLE IF NOT EXISTS chat_provider_connections (
 owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,provider text NOT NULL CHECK(provider IN ('openai','deepseek','openrouter','huggingface')),
 token_cipher text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,provider)
 ); DO $native_chat_migration$ BEGIN IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='chat_provider_connections'::regclass AND conname='chat_provider_connections_provider_check' AND pg_get_constraintdef(oid) NOT LIKE '%huggingface%') THEN ALTER TABLE chat_provider_connections DROP CONSTRAINT chat_provider_connections_provider_check; ALTER TABLE chat_provider_connections ADD CONSTRAINT chat_provider_connections_provider_check CHECK(provider IN ('openai','deepseek','openrouter','huggingface')); END IF; END; $native_chat_migration$; CREATE INDEX IF NOT EXISTS chat_conversations_owner_idx ON chat_conversations(owner_id,updated_at DESC);`;
export async function initNativeChat(){await q(NATIVE_CHAT_SCHEMA_SQL);}
export function nativeChatRouter(){
 const r=express.Router();
 r.use(requireAuth,(req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.get('/',async(req,res)=>{
  const search=typeof req.query.q==='string'?req.query.q.trim().slice(0,100):'';
  const {rows}=await q("SELECT id,title,updated_at,project_id,agent_id FROM chat_conversations WHERE owner_id=$1 AND ($2='' OR strpos(lower(title),lower($2))>0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(messages) AS m(value) WHERE strpos(lower(m.value->>'content'),lower($2))>0)) ORDER BY updated_at DESC LIMIT 100",[req.user.id,search]);
  res.json({conversations:rows});
 });
 r.post('/',async(req,res)=>{
  const project=req.body?.project_id??null,agent=req.body?.agent_id??null,owner=req.user.id;
  if((project!==null&&!validId(project))||(agent!==null&&!validId(agent)))return fail(res,400,'INVALID_CONTEXT');
  if(project&&!(await q('SELECT 1 FROM chat_projects WHERE id=$1 AND owner_id=$2 AND archived_at IS NULL',[project,owner])).rowCount)return fail(res,404,'PROJECT_NOT_FOUND');
  if(agent){const a=(await q('SELECT project_id FROM chat_agents WHERE id=$1 AND owner_id=$2 AND archived_at IS NULL',[agent,owner])).rows[0];if(!a)return fail(res,404,'AGENT_NOT_FOUND');if(a.project_id&&a.project_id!==project)return fail(res,409,'AGENT_PROJECT_MISMATCH')}
  const {rows}=await q("INSERT INTO chat_conversations(id,owner_id,project_id,agent_id) VALUES($1,$2,$3,$4) RETURNING id,title,updated_at,messages,project_id,agent_id",[randomUUID(),owner,project,agent]);
  res.status(201).json({conversation:rows[0]});
 });
 r.get('/providers',async(req,res)=>{
 const {rows}=await q('SELECT provider,updated_at FROM chat_provider_connections WHERE owner_id=$1',[req.user.id]);
 const managed=managedStatus();if(managed.configured)managed.quota=await managedQuota(req.user.id,undefined,'customer',managedRoutes()[0]?.provider==='fabric');
 res.json({managed,encryption_ready:upstreamEncryptionReady(),providers:Object.keys(PROVIDERS).map(provider=>({provider,configured:rows.some(x=>x.provider===provider),updated_at:rows.find(x=>x.provider===provider)?.updated_at||null}))});
 });
 r.put('/providers/:provider',async(req,res)=>{
 const provider=req.params.provider,key=req.body?.key;
 if(!validProvider(provider)||!allowedBearer(key)||key.length>512)return fail(res,400,'INVALID_PROVIDER_KEY');
 if(!upstreamEncryptionReady())return fail(res,503,'PROVIDER_ENCRYPTION_NOT_CONFIGURED');
 let models;try{models=await fetchCatalog(provider,key)}catch(e){return fail(res,502,/^PROVIDER_HTTP_\d+$/.test(e.message)?e.message:'MODEL_DISCOVERY_FAILED')}
 const cipher=sealProviderKey(key,req.user.id,provider);
 await q('INSERT INTO chat_provider_connections(owner_id,provider,token_cipher) VALUES($1,$2,$3) ON CONFLICT(owner_id,provider) DO UPDATE SET token_cipher=excluded.token_cipher,updated_at=now()',[req.user.id,provider,cipher]);
 res.json({provider,configured:true,models,discovery_verified:true});
 });
 r.delete('/providers/:provider',async(req,res)=>{
 if(!validProvider(req.params.provider))return fail(res,400,'INVALID_PROVIDER');
 await q('DELETE FROM chat_provider_connections WHERE owner_id=$1 AND provider=$2',[req.user.id,req.params.provider]);res.json({revoked:true});
 });
 r.get('/providers/:provider/models',async(req,res)=>{
 if(!validProvider(req.params.provider))return fail(res,400,'INVALID_PROVIDER');
 try{res.json({models:await fetchCatalog(req.params.provider,await storedKey(req.user.id,req.params.provider)),discovery_verified:true})}
 catch(e){return fail(res,502,/^(PROVIDER_HTTP_\d+|PROVIDER_CONNECTION_REQUIRED|PROVIDER_ENCRYPTION_NOT_CONFIGURED)$/.test(e.message)?e.message:'MODEL_DISCOVERY_FAILED')}
 });
 r.use('/:id',(req,res,next)=>uuid.test(req.params.id)?next():fail(res,404,'CONVERSATION_NOT_FOUND'));
 r.get('/:id',async(req,res)=>{
  const {rows}=await q('SELECT id,title,messages,updated_at,project_id,agent_id FROM chat_conversations WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);
  return rows.length?res.json({conversation:rows[0]}):fail(res,404,'CONVERSATION_NOT_FOUND');
 });
 r.patch('/:id',async(req,res)=>{
  const title=typeof req.body?.title==='string'?req.body.title.trim():'';
  if(!title||title.length>100)return fail(res,400,'INVALID_TITLE');
  const result=await q('UPDATE chat_conversations SET title=$3,updated_at=now() WHERE id=$1 AND owner_id=$2 RETURNING id,title,updated_at',[req.params.id,req.user.id,title]);
  return result.rowCount?res.json({conversation:result.rows[0]}):fail(res,404,'CONVERSATION_NOT_FOUND');
 });
 r.delete('/:id',async(req,res)=>{
  const result=await q('DELETE FROM chat_conversations WHERE id=$1 AND owner_id=$2 AND (running_until IS NULL OR running_until<now())',[req.params.id,req.user.id]);
  return result.rowCount?res.json({deleted:true}):fail(res,409,'CONVERSATION_UNAVAILABLE_OR_RUNNING');
 });
 r.post('/:id/turn',async(req,res)=>{
  let input;try{input=validateTurn(req.body)}catch{return fail(res,400,'INVALID_CHAT_INPUT')}
  const owner=req.user.id,id=req.params.id,run=randomUUID();
  if(input.provider==='managed'){try{input.key=managedCredential()}catch{return fail(res,503,'MANAGED_INFERENCE_NOT_CONFIGURED')}}else if(input.key===undefined){try{input.key=await storedKey(owner,input.provider)}catch(e){return fail(res,409,/^PROVIDER_(CONNECTION_REQUIRED|ENCRYPTION_NOT_CONFIGURED)$/.test(e.message)?e.message:'PROVIDER_RECONNECT_REQUIRED')}}
  const locked=await q("UPDATE chat_conversations SET run_id=$3,running_until=now()+interval '120 seconds' WHERE id=$1 AND owner_id=$2 AND (running_until IS NULL OR running_until<now()) RETURNING messages,project_id,agent_id",[id,owner,run]);
  if(!locked.rowCount)return fail(res,409,'CONVERSATION_UNAVAILABLE_OR_RUNNING');
  const abort=new AbortController(),signal=AbortSignal.any([abort.signal,AbortSignal.timeout(90000)]);
  const onClose=()=>abort.abort();res.on('close',onClose);
  const event=(type,data)=>{if(!res.destroyed)res.write('data: '+JSON.stringify({type,...data})+'\n\n')};
  let transport=null;
  try{
   const history=locked.rows[0].messages;
   if(!Array.isArray(history)||history.length>=100)return fail(res,409,'CONVERSATION_LIMIT_START_NEW_CHAT');
   let context;try{context=await workspaceContext(owner,locked.rows[0].project_id,locked.rows[0].agent_id,input)}catch(e){return fail(res,409,/^(AGENT_NOT_FOUND|PROJECT_NOT_FOUND|AGENT_CONFIG_CHANGED|AGENT_PROJECT_MISMATCH|INVALID_CONTEXT)$/.test(e.message)?e.message:'CONTEXT_UNAVAILABLE')}
   const messages=planningMessages([...context.messages,...history.slice(-24).map(({role,content})=>({role,content})),{role:'user',content:input.prompt}],input.mode);
   const managed=input.provider==='managed';
   const endpoint=managed?MANAGED_ENDPOINT:PROVIDERS[input.provider];
   let lane='customer';if(managed){try{lane=await managedLane(req)}catch{return fail(res,401,'ACCEPTANCE_IDENTITY_INVALID')}}
   transport=managed?createManagedTransport(process.env,fetch,lane):null;const request=transport?transport.request:fetch;
   if(managed){if(!managedContextAllowed(messages))return fail(res,413,'MANAGED_CONTEXT_LIMIT');try{await reserveManagedTurn(owner,undefined,lane,managedRoutes()[0]?.provider==='fabric')}catch(e){if(e.message==='MANAGED_DAILY_LIMIT')return managedLimitResponse(res,owner,lane,managedRoutes()[0]?.provider==='fabric');throw e;}}
   const augmented=await augmentChat({owner,source:input.source,messages,endpoint,key:input.key,model:input.model,signal,request,maxRounds:managed?2:4,planEvidence:input.mode==='plan'});
   const upstream=await request(endpoint,{method:'POST',redirect:'error',signal,headers:{'Authorization':'Bearer '+input.key,'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:augmented.messages,stream:true,max_tokens:managed?1024:2048})});
   if(!upstream.ok){await upstream.body?.cancel();const actualProvider=transport?.lastAttempt?.provider||transport?.provider||input.provider;if(managed)observeManagedProvider(classifyManagedProviderStatus(upstream.status),Date.now(),actualProvider);console.warn(JSON.stringify({event:'chat_provider_failure',provider:actualProvider,model:transport?.lastAttempt?.model||input.model,status:upstream.status,attempts:transport?.attempts||[]}));return lane==='acceptance'?res.status(502).json({error:'PROVIDER_HTTP_'+upstream.status,provider:actualProvider,model:transport?.lastAttempt?.model||input.model,attempts:transport?.attempts||[]}):fail(res,502,'PROVIDER_HTTP_'+upstream.status);}
   if(!upstream.body||!upstream.headers.get('content-type')?.includes('text/event-stream')){await upstream.body?.cancel();return fail(res,502,'PROVIDER_STREAM_UNAVAILABLE');}
   res.set({'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no','Cache-Control':'no-store'});res.flushHeaders();
   for(const receipt of augmented.receipts)event('tool',receipt);
   let answer='',usage=null,observedModel=null;
   for await(const chunk of providerEvents(upstream.body)){
    if(typeof chunk.model==='string'&&chunk.model.length<=200)observedModel=chunk.model;
    const delta=chunk.choices?.[0]?.delta?.content;
    if(typeof delta==='string'&&delta){
     answer+=delta;if(answer.length>48000)throw Error('OUTPUT_LIMIT');
     event('delta',{text:delta});
    }
    if(chunk.usage&&Number.isFinite(chunk.usage.total_tokens))usage={total_tokens:chunk.usage.total_tokens};
   }
   if(!answer.trim())throw Error('EMPTY_PROVIDER_RESPONSE');
   if(signal.aborted)throw Error('CANCELLED');
   const planningReview=input.mode==='plan'?reviewNativePlan({answer,objective:input.prompt,receipts:augmented.receipts,prior:history.filter(m=>m.role==='assistant'&&m.mode==='plan').at(-1)?.planning_review}):null;
   const next=[...history,{role:'user',content:input.prompt,...(input.mode?{mode:input.mode}:{})},{role:'assistant',content:answer,...(input.mode?{mode:input.mode,planning_sources:input.source||'none',planning_review:planningReview}:{}),provider:input.provider,model:input.model,observed_model:observedModel||transport?.model||null,actual_provider:transport?.provider||input.provider,usage,tools:augmented.receipts,context:{agent:context.agent,project:context.project,documents:context.documents,retrieval:context.retrieval}}];
   const saved=await q("UPDATE chat_conversations SET messages=$4::jsonb,title=CASE WHEN title='New conversation' THEN $5 ELSE title END,updated_at=now(),run_id=NULL,running_until=NULL WHERE id=$1 AND owner_id=$2 AND run_id=$3 RETURNING id",[id,owner,run,JSON.stringify(next),input.prompt.slice(0,80)]);
   if(!saved.rowCount)throw Error('SAVE_FAILED');
   if(managed)observeManagedProvider('inference_succeeded');
   event('done',{usage,observed_model:observedModel||transport?.model||null,actual_provider:transport?.provider||input.provider});res.end();
  }catch(e){
   if(input.provider==='managed'){const http=/^TOOL_MODEL_HTTP_(\d+)$/.exec(String(e?.message));if(http)observeManagedProvider(classifyManagedProviderStatus(Number(http[1])));}
   if(input.provider==='managed')console.warn(JSON.stringify({event:'managed_chat_failure',provider:transport?.lastAttempt?.provider||transport?.provider||null,model:transport?.lastAttempt?.model||transport?.model||null,attempts:transport?.attempts||[],code:/^[A-Z][A-Z0-9_]{2,100}$/.test(String(e?.message))?e.message:'MANAGED_OPERATION_FAILED'}));
   if(!res.destroyed){if(res.headersSent){event('error',{error:'CHAT_INTERRUPTED_NOT_SAVED'});res.end()}else fail(res,502,/^(TOOL_MODEL_HTTP_[0-9]+|NO_READ_TOOLS_AVAILABLE|GOOGLE_[A-Z0-9_]+|JUDGEME_[A-Z0-9_]+|INVALID_TOOL_CALL|INVALID_TOOL_ARGUMENTS|TOOL_CALL_LIMIT)$/.test(e.message)?e.message:'PROVIDER_OR_CHAT_UNAVAILABLE');}
  }finally{
   res.off('close',onClose);
   await q('UPDATE chat_conversations SET run_id=NULL,running_until=NULL WHERE id=$1 AND owner_id=$2 AND run_id=$3',[id,owner,run]).catch(()=>{});
  }
 });
 return r;
}
