import express from 'express';
import {randomUUID} from 'node:crypto';
import {q} from './db.mjs';
import {PROVIDERS,storedKey,fetchCatalog} from './native-chat.mjs';
import {explicitScope} from './agent-access.mjs';

const modelPattern=/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/;
export const RESPONSES_PROVIDERS=Object.freeze({openai:'https://api.openai.com/v1/responses'});
const roles=new Set(['system','developer','user','assistant','tool']);
const fail=(res,status,code,extra={})=>res.status(status).json({error:{message:code,type:'invalid_request_error',code,...extra}});
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);

export function parseModelRef(value,providers=PROVIDERS){
 if(typeof value!=='string'||value.length>220)return null;
 const split=value.indexOf(':');
 if(split<1)return null;
 const provider=value.slice(0,split),model=value.slice(split+1);
 if(!Object.hasOwn(providers,provider)||!modelPattern.test(model))return null;
 return {provider,model};
}

export function validateChatCompletion(body,providers=PROVIDERS){
 if(!object(body))throw Error('INVALID_REQUEST_BODY');
 const ref=parseModelRef(body.model,providers);
 if(!ref)throw Error('INVALID_MODEL');
 if(!Array.isArray(body.messages)||body.messages.length<1||body.messages.length>100)throw Error('INVALID_MESSAGES');
 let total=0;
 for(const m of body.messages){
  if(!object(m)||!roles.has(m.role))throw Error('INVALID_MESSAGE');
  if(typeof m.content==='string'){total+=m.content.length;}
  else if(Array.isArray(m.content)){
   if(m.content.length>64||m.content.some(p=>!object(p)||p.type!=='text'||typeof p.text!=='string'))throw Error('UNSUPPORTED_MESSAGE_CONTENT');
   total+=m.content.reduce((n,p)=>n+p.text.length,0);
  }else if(!(m.role==='assistant'&&m.content===null&&Array.isArray(m.tool_calls)))throw Error('INVALID_MESSAGE_CONTENT');
  if(m.role==='tool'&&(typeof m.tool_call_id!=='string'||m.tool_call_id.length>200))throw Error('INVALID_TOOL_MESSAGE');
  if(m.tool_calls!==undefined){
   if(m.role!=='assistant'||!Array.isArray(m.tool_calls)||m.tool_calls.length>64)throw Error('INVALID_TOOL_CALLS');
   for(const call of m.tool_calls){
    if(!object(call)||call.type!=='function'||typeof call.id!=='string'||call.id.length>200||!object(call.function)||typeof call.function.name!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(call.function.name)||typeof call.function.arguments!=='string'||call.function.arguments.length>30000)throw Error('INVALID_TOOL_CALL');
   }
  }
 }
 if(total>1500000)throw Error('INPUT_TOO_LARGE');
 if(body.tools!==undefined){
  if(!Array.isArray(body.tools)||body.tools.length>64)throw Error('INVALID_TOOLS');
  for(const t of body.tools){
   if(!object(t)||t.type!=='function'||!object(t.function)||typeof t.function.name!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(t.function.name)||!object(t.function.parameters))throw Error('INVALID_TOOL_SCHEMA');
  }
  if(JSON.stringify(body.tools).length>150000)throw Error('TOOL_SCHEMA_TOO_LARGE');
 }
 if(body.stream!==undefined&&typeof body.stream!=='boolean')throw Error('INVALID_STREAM');
 if(body.max_tokens!==undefined&&!int(body.max_tokens,1,32768))throw Error('INVALID_MAX_TOKENS');
 if(body.max_completion_tokens!==undefined&&!int(body.max_completion_tokens,1,32768))throw Error('INVALID_MAX_COMPLETION_TOKENS');
 if(body.max_tokens!==undefined&&body.max_completion_tokens!==undefined)throw Error('AMBIGUOUS_TOKEN_LIMIT');
 if(body.temperature!==undefined&&(typeof body.temperature!=='number'||!Number.isFinite(body.temperature)||body.temperature<0||body.temperature>2))throw Error('INVALID_TEMPERATURE');
 if(body.top_p!==undefined&&(typeof body.top_p!=='number'||!Number.isFinite(body.top_p)||body.top_p<0||body.top_p>1))throw Error('INVALID_TOP_P');
 if(body.n!==undefined&&!int(body.n,1,4))throw Error('INVALID_N');
 if(body.stop!==undefined&&!(typeof body.stop==='string'||Array.isArray(body.stop)&&body.stop.length<=4&&body.stop.every(x=>typeof x==='string'&&x.length<=200)))throw Error('INVALID_STOP');
 if(body.tool_choice!==undefined&&!(typeof body.tool_choice==='string'||object(body.tool_choice)))throw Error('INVALID_TOOL_CHOICE');
 if(body.response_format!==undefined&&!object(body.response_format))throw Error('INVALID_RESPONSE_FORMAT');
 if(body.stream_options!==undefined&&!object(body.stream_options))throw Error('INVALID_STREAM_OPTIONS');
 return {...ref,stream:body.stream===true};
}

export function validateResponsesRequest(body,providers=RESPONSES_PROVIDERS){
 if(!object(body))throw Error('INVALID_REQUEST_BODY');
 const ref=parseModelRef(body.model,providers);
 if(!ref)throw Error('INVALID_MODEL');
 if(body.input===undefined&&typeof body.previous_response_id!=='string')throw Error('INVALID_INPUT');
 if(typeof body.input==='string'&&body.input.length>1500000)throw Error('INPUT_TOO_LARGE');
 if(Array.isArray(body.input)&&body.input.length>100)throw Error('INPUT_TOO_LARGE');
 if(body.instructions!==undefined&&(typeof body.instructions!=='string'||body.instructions.length>100000))throw Error('INVALID_INSTRUCTIONS');
 if(body.tools!==undefined&&(!Array.isArray(body.tools)||body.tools.length>128||JSON.stringify(body.tools).length>150000))throw Error('INVALID_TOOLS');
 if(body.stream!==undefined&&typeof body.stream!=='boolean')throw Error('INVALID_STREAM');
 if(body.max_output_tokens!==undefined&&!int(body.max_output_tokens,1,32768))throw Error('INVALID_MAX_OUTPUT_TOKENS');
 if(body.temperature!==undefined&&(typeof body.temperature!=='number'||!Number.isFinite(body.temperature)||body.temperature<0||body.temperature>2))throw Error('INVALID_TEMPERATURE');
 if(body.top_p!==undefined&&(typeof body.top_p!=='number'||!Number.isFinite(body.top_p)||body.top_p<0||body.top_p>1))throw Error('INVALID_TOP_P');
 return {...ref,stream:body.stream===true};
}

export function normalizeUsage(usage,provider){
 if(!object(usage))return {prompt_tokens:null,completion_tokens:null,total_tokens:null,reported_cost_usd:null};
 const safe=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const prompt=safe(usage.prompt_tokens??usage.input_tokens);
 const completion=safe(usage.completion_tokens??usage.output_tokens);
 const total=safe(usage.total_tokens)??(prompt!==null&&completion!==null?prompt+completion:null);
 const rawCost=provider==='openrouter'?(usage.cost_usd??usage.cost):usage.cost_usd;
 const cost=typeof rawCost==='number'&&Number.isFinite(rawCost)&&rawCost>=0?rawCost:null;
 return {prompt_tokens:prompt,completion_tokens:completion,total_tokens:total,reported_cost_usd:cost};
}

export function extractSseUsage(text,provider){
 let result=null;
 for(const line of String(text||'').split(/\r?\n/)){
  if(!line.startsWith('data:'))continue;
  const data=line.slice(5).trim();
  if(!data||data==='[DONE]')continue;
  try{const parsed=JSON.parse(data);const rawUsage=parsed?.usage||parsed?.response?.usage;if(rawUsage)result=normalizeUsage(rawUsage,provider);}catch{}
 }
 return result;
}

export const MODEL_API_SCHEMA_SQL=`CREATE TABLE IF NOT EXISTS model_api_usage(
 request_id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 key_id uuid NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
 provider text NOT NULL,
 model text NOT NULL,
 status text NOT NULL DEFAULT 'started',
 prompt_tokens bigint,
 completion_tokens bigint,
 total_tokens bigint,
 reported_cost_usd numeric(18,8),
 provider_status integer,
 duration_ms integer,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS model_api_usage_owner_month_idx ON model_api_usage(account_id,created_at DESC);
CREATE INDEX IF NOT EXISTS model_api_usage_key_idx ON model_api_usage(key_id,created_at DESC);`;

export async function initModelApi(){await q(MODEL_API_SCHEMA_SQL);}

async function boundedText(response,maxBytes=12*1024*1024){
 if(!response.body)return '';
 const reader=response.body.getReader(),parts=[];let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>maxBytes)throw Error('UPSTREAM_RESPONSE_TOO_LARGE');
   parts.push(Buffer.from(value));
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return Buffer.concat(parts).toString('utf8');
}

function providerError(status){
 if(status===401||status===403)return {status:502,code:'PROVIDER_AUTH_FAILED'};
 if(status===429)return {status:429,code:'PROVIDER_RATE_LIMITED'};
 if(status>=500)return {status:502,code:'PROVIDER_UNAVAILABLE'};
 return {status:400,code:'PROVIDER_REJECTED_REQUEST'};
}

export function modelApiRouter({readKey,query=q,resolveKey=storedKey,providerUrls=PROVIDERS,responsesUrls=RESPONSES_PROVIDERS,catalog=fetchCatalog,fetcher=fetch}={}){
 if(typeof readKey!=='function')throw Error('MODEL_API_AUTH_REQUIRED');
 const r=express.Router();
 const auth=async(req,res,next)=>{
  try{
   const principal=await readKey(req.get('authorization'));
   if(!principal){res.set('WWW-Authenticate','Bearer error="invalid_token"');return fail(res,401,'INVALID_API_KEY');}
   if(!explicitScope(principal,'model:invoke'))return fail(res,403,'INSUFFICIENT_SCOPE',{required_scope:'model:invoke'});
   req.modelPrincipal=principal;next();
  }catch{return fail(res,503,'AUTHORIZATION_UNAVAILABLE');}
 };
 const start=async(principal,requestId,provider,model)=>{
  await query('INSERT INTO model_api_usage(request_id,account_id,key_id,provider,model,status) VALUES($1,$2,$3,$4,$5,$6)',[requestId,principal.id,principal.key_id,provider,model,'started']);
 };
 const finish=async(requestId,provider,usage,status,providerStatus,duration)=>{
  await query('UPDATE model_api_usage SET prompt_tokens=$2,completion_tokens=$3,total_tokens=$4,reported_cost_usd=$5,status=$6,provider_status=$7,duration_ms=$8 WHERE request_id=$1',[requestId,usage?.prompt_tokens??null,usage?.completion_tokens??null,usage?.total_tokens??null,usage?.reported_cost_usd??null,status,providerStatus??null,Math.max(0,Math.min(2147483647,Math.trunc(duration)))]);
 };
 r.get('/models',auth,async(req,res)=>{
  try{
   const connected=(await query('SELECT provider FROM chat_provider_connections WHERE owner_id=$1 ORDER BY provider',[req.modelPrincipal.id])).rows;
   const models=[];
   const results=await Promise.allSettled(connected.map(async row=>{
    const provider=row.provider;
    if(!Object.hasOwn(providerUrls,provider))return [];
    const key=await resolveKey(req.modelPrincipal.id,provider);
    return (await catalog(provider,key)).map(m=>({id:provider+':'+m.id,object:'model',created:0,owned_by:provider,name:m.name,context_length:m.context_length,tool_calling:m.tool_calling}));
   }));
   for(const result of results)if(result.status==='fulfilled')models.push(...result.value);
   if(!models.length)return fail(res,409,'NO_CONNECTED_MODEL_PROVIDER');
   res.set('Cache-Control','no-store').json({object:'list',data:models});
  }catch{return fail(res,503,'MODEL_CATALOG_UNAVAILABLE');}
 });
 r.get('/usage',auth,async(req,res)=>{
  try{
   const row=(await query(`SELECT count(*)::int AS requests,
    coalesce(sum(prompt_tokens),0)::bigint AS prompt_tokens,
    coalesce(sum(completion_tokens),0)::bigint AS completion_tokens,
    coalesce(sum(total_tokens),0)::bigint AS total_tokens,
    coalesce(sum(reported_cost_usd),0)::numeric AS provider_reported_cost_usd
    FROM model_api_usage WHERE account_id=$1 AND created_at>=date_trunc('month',now())`,[req.modelPrincipal.id])).rows[0]||{};
   res.set('Cache-Control','no-store').json({period:'current_calendar_month',requests:Number(row.requests||0),prompt_tokens:Number(row.prompt_tokens||0),completion_tokens:Number(row.completion_tokens||0),total_tokens:Number(row.total_tokens||0),provider_reported_cost_usd:Number(row.provider_reported_cost_usd||0),cost_basis:'provider_reported_only; missing provider cost is not estimated'});
  }catch{return fail(res,503,'USAGE_UNAVAILABLE');}
 });
 r.post('/responses',auth,async(req,res)=>{
  let parsed;
  try{parsed=validateResponsesRequest(req.body,responsesUrls);}catch(e){return fail(res,400,e.message||'INVALID_REQUEST');}
  let providerKey;
  try{providerKey=await resolveKey(req.modelPrincipal.id,parsed.provider);}catch(e){return fail(res,409,e.message==='PROVIDER_ENCRYPTION_NOT_CONFIGURED'?'PROVIDER_ENCRYPTION_NOT_CONFIGURED':'PROVIDER_CONNECTION_REQUIRED',{provider:parsed.provider});}
  const requestId=randomUUID(),started=Date.now();
  try{await start(req.modelPrincipal,requestId,parsed.provider,parsed.model);}catch{return fail(res,503,'USAGE_RESERVATION_UNAVAILABLE');}
  const controller=new AbortController();
  res.on('close',()=>{if(!res.writableEnded)controller.abort();});
  let upstream;
  try{
   const body={...req.body,model:parsed.model};
   const headers={Authorization:'Bearer '+providerKey,'Content-Type':'application/json',Accept:parsed.stream?'text/event-stream':'application/json'};
   upstream=await fetcher(responsesUrls[parsed.provider],{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});
  }catch{
   await finish(requestId,parsed.provider,null,'upstream_unavailable',null,Date.now()-started).catch(()=>{});
   return fail(res,502,'UPSTREAM_UNAVAILABLE',{provider:parsed.provider,request_id:requestId});
  }
  if(!upstream.ok){
   const mapped=providerError(upstream.status);await upstream.body?.cancel().catch(()=>{});
   await finish(requestId,parsed.provider,null,'upstream_error',upstream.status,Date.now()-started).catch(()=>{});
   return fail(res,mapped.status,mapped.code,{provider:parsed.provider,upstream_status:upstream.status,request_id:requestId});
  }
  res.set('Cache-Control','no-store').set('X-Foundry-Request-Id',requestId).set('X-Foundry-Provider',parsed.provider).set('X-Foundry-Model',parsed.model);
  if(parsed.stream){
   if(!upstream.body){await finish(requestId,parsed.provider,null,'empty_stream',upstream.status,Date.now()-started).catch(()=>{});return fail(res,502,'EMPTY_PROVIDER_STREAM',{request_id:requestId});}
   res.status(200).set('Content-Type',upstream.headers.get('content-type')||'text/event-stream').set('X-Accel-Buffering','no');
   let carry='',usage=null,completed=true;const decoder=new TextDecoder();
   const consume=text=>{
    carry+=text;let index;
    while((index=carry.indexOf('\n'))>=0){
     const line=carry.slice(0,index).trim();carry=carry.slice(index+1);
     if(line.startsWith('data:')){const data=line.slice(5).trim();if(data&&data!=='[DONE]'){try{const event=JSON.parse(data);const raw=event?.usage||event?.response?.usage;if(raw)usage=normalizeUsage(raw,parsed.provider);}catch{}}}
    }
   };
   try{
    for await(const chunk of upstream.body){if(res.destroyed){completed=false;break;}const buffer=Buffer.from(chunk);res.write(buffer);consume(decoder.decode(buffer,{stream:true}));}
    consume(decoder.decode());if(carry.startsWith('data:')){const tail=extractSseUsage(carry,parsed.provider);if(tail)usage=tail;}
    if(!res.destroyed)res.end();
   }catch{completed=false;if(!res.destroyed)res.end();}
   await finish(requestId,parsed.provider,usage,completed?'completed':'partial',upstream.status,Date.now()-started).catch(()=>{});
   return;
  }
  try{
   const text=await boundedText(upstream);
   const payload=JSON.parse(text);
   const usage=normalizeUsage(payload.usage||payload.response?.usage,parsed.provider);
   await finish(requestId,parsed.provider,usage,'completed',upstream.status,Date.now()-started);
   return res.status(200).json(payload);
  }catch(e){
   await finish(requestId,parsed.provider,null,'invalid_provider_response',upstream.status,Date.now()-started).catch(()=>{});
   return fail(res,502,e.message==='UPSTREAM_RESPONSE_TOO_LARGE'?'UPSTREAM_RESPONSE_TOO_LARGE':'INVALID_PROVIDER_RESPONSE',{request_id:requestId});
  }
 });
 r.post('/chat/completions',auth,async(req,res)=>{
  let parsed;
  try{parsed=validateChatCompletion(req.body,providerUrls);}catch(e){return fail(res,400,e.message||'INVALID_REQUEST');}
  let providerKey;
  try{providerKey=await resolveKey(req.modelPrincipal.id,parsed.provider);}catch(e){return fail(res,409,e.message==='PROVIDER_ENCRYPTION_NOT_CONFIGURED'?'PROVIDER_ENCRYPTION_NOT_CONFIGURED':'PROVIDER_CONNECTION_REQUIRED',{provider:parsed.provider});}
  const requestId=randomUUID(),started=Date.now();
  try{await start(req.modelPrincipal,requestId,parsed.provider,parsed.model);}catch{return fail(res,503,'USAGE_RESERVATION_UNAVAILABLE');}
  const controller=new AbortController();
  res.on('close',()=>{if(!res.writableEnded)controller.abort();});
  let upstream;
  try{
   const body={...req.body,model:parsed.model};
   if(parsed.stream&&body.stream_options?.include_usage!==true)body.stream_options={...(body.stream_options||{}),include_usage:true};
   const headers={Authorization:'Bearer '+providerKey,'Content-Type':'application/json',Accept:parsed.stream?'text/event-stream':'application/json'};
   if(parsed.provider==='openrouter'){headers['HTTP-Referer']='https://mcp.noetfield.com';headers['X-Title']='MCP Foundry';}
   upstream=await fetcher(providerUrls[parsed.provider],{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});
  }catch{
   await finish(requestId,parsed.provider,null,'upstream_unavailable',null,Date.now()-started).catch(()=>{});
   return fail(res,502,'UPSTREAM_UNAVAILABLE',{provider:parsed.provider,request_id:requestId});
  }
  if(!upstream.ok){
   const mapped=providerError(upstream.status);await upstream.body?.cancel().catch(()=>{});
   await finish(requestId,parsed.provider,null,'upstream_error',upstream.status,Date.now()-started).catch(()=>{});
   return fail(res,mapped.status,mapped.code,{provider:parsed.provider,upstream_status:upstream.status,request_id:requestId});
  }
  res.set('Cache-Control','no-store').set('X-Foundry-Request-Id',requestId).set('X-Foundry-Provider',parsed.provider).set('X-Foundry-Model',parsed.model);
  if(parsed.stream){
   if(!upstream.body){await finish(requestId,parsed.provider,null,'empty_stream',upstream.status,Date.now()-started).catch(()=>{});return fail(res,502,'EMPTY_PROVIDER_STREAM',{request_id:requestId});}
   res.status(200).set('Content-Type',upstream.headers.get('content-type')||'text/event-stream').set('X-Accel-Buffering','no');
   let carry='',usage=null,completed=true;
   const decoder=new TextDecoder();
   const consume=text=>{
    carry+=text;let index;
    while((index=carry.indexOf('\n'))>=0){
     const line=carry.slice(0,index).trim();carry=carry.slice(index+1);
     if(line.startsWith('data:')){const data=line.slice(5).trim();if(data&&data!=='[DONE]'){try{const parsedEvent=JSON.parse(data);if(parsedEvent.usage)usage=normalizeUsage(parsedEvent.usage,parsed.provider);}catch{}}}
    }
   };
   try{
    for await(const chunk of upstream.body){
     if(res.destroyed){completed=false;break;}
     const buffer=Buffer.from(chunk);res.write(buffer);consume(decoder.decode(buffer,{stream:true}));
    }
    consume(decoder.decode());if(carry.startsWith('data:')){const tail=extractSseUsage(carry,parsed.provider);if(tail)usage=tail;}
    if(!res.destroyed)res.end();
   }catch{completed=false;if(!res.destroyed)res.end();}
   await finish(requestId,parsed.provider,usage,completed?'completed':'partial',upstream.status,Date.now()-started).catch(()=>{});
   return;
  }
  try{
   const text=await boundedText(upstream);
   const payload=JSON.parse(text);
   const usage=normalizeUsage(payload.usage,parsed.provider);
   await finish(requestId,parsed.provider,usage,'completed',upstream.status,Date.now()-started);
   return res.status(200).json(payload);
  }catch(e){
   await finish(requestId,parsed.provider,null,'invalid_provider_response',upstream.status,Date.now()-started).catch(()=>{});
   return fail(res,502,e.message==='UPSTREAM_RESPONSE_TOO_LARGE'?'UPSTREAM_RESPONSE_TOO_LARGE':'INVALID_PROVIDER_RESPONSE',{request_id:requestId});
  }
 });
 return r;
}
