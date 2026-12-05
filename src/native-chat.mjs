import express from 'express';
import {randomUUID} from 'node:crypto';
import {q,requireAuth} from './db.mjs';

export const PROVIDERS=Object.freeze({
 openai:'https://api.openai.com/v1/chat/completions',
 deepseek:'https://api.deepseek.com/chat/completions',
 openrouter:'https://openrouter.ai/api/v1/chat/completions'
});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(res,status,error)=>res.status(status).json({error});
export function validateTurn(body){
 const {provider,model,key,prompt}=body||{};
 if(!Object.hasOwn(PROVIDERS,provider)||typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(model)||typeof key!=='string'||key.length<8||key.length>512||!/^[!-~]+$/.test(key)||typeof prompt!=='string'||!prompt.trim()||prompt.length>12000)throw Error('INVALID_CHAT_INPUT');
 return {provider,model,key,prompt:prompt.trim()};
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
export async function initNativeChat(){
 await q(`CREATE TABLE IF NOT EXISTS chat_conversations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 title text NOT NULL DEFAULT 'New conversation', messages jsonb NOT NULL DEFAULT '[]'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now(), run_id uuid, running_until timestamptz
 ); CREATE INDEX IF NOT EXISTS chat_conversations_owner_idx ON chat_conversations(owner_id,updated_at DESC);`);
}
export function nativeChatRouter(){
 const r=express.Router();
 r.use(requireAuth,(req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.get('/',async(req,res)=>{
  const search=typeof req.query.q==='string'?req.query.q.slice(0,100):'';
  const {rows}=await q("SELECT id,title,updated_at FROM chat_conversations WHERE owner_id=$1 AND ($2='' OR strpos(lower(title),lower($2))>0) ORDER BY updated_at DESC LIMIT 100",[req.user.id,search]);
  res.json({conversations:rows});
 });
 r.post('/',async(req,res)=>{
  const {rows}=await q("INSERT INTO chat_conversations(id,owner_id) VALUES($1,$2) RETURNING id,title,updated_at,messages",[randomUUID(),req.user.id]);
  res.status(201).json({conversation:rows[0]});
 });
 r.use('/:id',(req,res,next)=>uuid.test(req.params.id)?next():fail(res,404,'CONVERSATION_NOT_FOUND'));
 r.get('/:id',async(req,res)=>{
  const {rows}=await q('SELECT id,title,messages,updated_at FROM chat_conversations WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);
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
  const locked=await q("UPDATE chat_conversations SET run_id=$3,running_until=now()+interval '120 seconds' WHERE id=$1 AND owner_id=$2 AND (running_until IS NULL OR running_until<now()) RETURNING messages",[id,owner,run]);
  if(!locked.rowCount)return fail(res,409,'CONVERSATION_UNAVAILABLE_OR_RUNNING');
  const abort=new AbortController(),signal=AbortSignal.any([abort.signal,AbortSignal.timeout(90000)]);
  const onClose=()=>abort.abort();res.on('close',onClose);
  const event=(type,data)=>{if(!res.destroyed)res.write('data: '+JSON.stringify({type,...data})+'\n\n')};
  try{
   const history=locked.rows[0].messages;
   if(!Array.isArray(history)||history.length>=100)return fail(res,409,'CONVERSATION_LIMIT_START_NEW_CHAT');
   const messages=[...history.slice(-24).map(({role,content})=>({role,content})),{role:'user',content:input.prompt}];
   const upstream=await fetch(PROVIDERS[input.provider],{method:'POST',redirect:'error',signal,headers:{'Authorization':'Bearer '+input.key,'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages,stream:true,max_tokens:2048})});
   if(!upstream.ok){await upstream.body?.cancel();return fail(res,502,'PROVIDER_HTTP_'+upstream.status);}
   if(!upstream.body||!upstream.headers.get('content-type')?.includes('text/event-stream')){await upstream.body?.cancel();return fail(res,502,'PROVIDER_STREAM_UNAVAILABLE');}
   res.set({'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no','Cache-Control':'no-store'});res.flushHeaders();
   let answer='',usage=null;
   for await(const chunk of providerEvents(upstream.body)){
    const delta=chunk.choices?.[0]?.delta?.content;
    if(typeof delta==='string'&&delta){
     answer+=delta;if(answer.length>48000)throw Error('OUTPUT_LIMIT');
     event('delta',{text:delta});
    }
    if(chunk.usage&&Number.isFinite(chunk.usage.total_tokens))usage={total_tokens:chunk.usage.total_tokens};
   }
   if(!answer.trim())throw Error('EMPTY_PROVIDER_RESPONSE');
   if(signal.aborted)throw Error('CANCELLED');
   const next=[...history,{role:'user',content:input.prompt},{role:'assistant',content:answer,provider:input.provider,model:input.model,usage}];
   const saved=await q("UPDATE chat_conversations SET messages=$4::jsonb,title=CASE WHEN title='New conversation' THEN $5 ELSE title END,updated_at=now(),run_id=NULL,running_until=NULL WHERE id=$1 AND owner_id=$2 AND run_id=$3 RETURNING id",[id,owner,run,JSON.stringify(next),input.prompt.slice(0,80)]);
   if(!saved.rowCount)throw Error('SAVE_FAILED');
   event('done',{usage});res.end();
  }catch{
   if(!res.destroyed){if(res.headersSent){event('error',{error:'CHAT_INTERRUPTED_NOT_SAVED'});res.end()}else fail(res,502,'PROVIDER_OR_CHAT_UNAVAILABLE');}
  }finally{
   res.off('close',onClose);
   await q('UPDATE chat_conversations SET run_id=NULL,running_until=NULL WHERE id=$1 AND owner_id=$2 AND run_id=$3',[id,owner,run]).catch(()=>{});
  }
 });
 return r;
}
