import express from 'express';
import {randomUUID,createHash} from 'node:crypto';
import {fetch as undiciFetch} from 'undici';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {q} from './db.mjs';
import {validatedTarget,publicDispatcher} from './security.mjs';
import {allowedBearer,encryptUpstreamKey,decryptUpstreamKey} from './upstream.mjs';
import {outboundTargetAllowed,outboundAccessToken} from './oauth.mjs';
import {normalizeJsonSchema,managedParamSchema} from './managed-json-schema.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const nameOk=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v);
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const fingerprint=v=>createHash('sha256').update(canon(v)).digest('hex');
export const isExternalSource=v=>typeof v==='string'&&v.startsWith('external:')&&uuid.test(v.slice(9));
export function endpointURL(value){
 if(typeof value!=='string'||value.length>1000||value.includes('#'))throw Error('INVALID_EXTERNAL_ENDPOINT');
 const u=validatedTarget(value);if(u.search)throw Error('INVALID_EXTERNAL_ENDPOINT');return u;
}
export function externalCatalog(tools){
 if(!Array.isArray(tools)||tools.length>100)throw Error('EXTERNAL_CATALOG_TOO_LARGE');
 const out=[],names=new Set();
 for(const t of tools){
  if(!nameOk(t?.name)||names.has(t.name))throw Error('INVALID_EXTERNAL_CATALOG');
  names.add(t.name);
  if(t.annotations?.readOnlyHint!==true||t.annotations?.destructiveHint===true)continue;
  try{
   const original=t.inputSchema;
   if(!original||typeof original!=='object'||Array.isArray(original))continue;
   const {$schema:declaredDialect,...schema}=original;
   if(declaredDialect!==undefined&&!['https://json-schema.org/draft/2020-12/schema','http://json-schema.org/draft-07/schema#','https://json-schema.org/draft/2019-09/schema'].includes(declaredDialect))continue;
   if(schema.type==='object'&&schema.properties===undefined&&(!schema.required||schema.required.length===0))schema.properties={};
   const inputSchema=normalizeJsonSchema(schema,original);
   if(inputSchema.type!=='object')continue;
   out.push({name:t.name,description:String(t.description||t.name).slice(0,1000),inputSchema,contract:fingerprint({name:t.name,description:t.description||'',inputSchema:t.inputSchema,annotations:t.annotations})});
  }catch{/* Unsupported schemas remain undispatched, not silently weakened. */}
 }
 return out;
}
export async function openRemote(endpoint,token,signal,{inspectOnly=false}={}){
 const url=endpointURL(endpoint),dispatcher=await publicDispatcher(url,{connections:2}),stop=new AbortController(),lifetime=AbortSignal.any([signal||new AbortController().signal,stop.signal,AbortSignal.timeout(60000)]);
 const negotiation={requested:null,negotiated:null,http_status:null};
 let catalogStatus=null;
 const guardedFetch=async(input,init={})=>{
  const target=new URL(input instanceof Request?input.url:String(input));
  if(target.href!==url.href)throw Error('EXTERNAL_ENDPOINT_CHANGED');
  const headers=new Headers(init.headers);headers.delete('authorization');headers.delete('cookie');
  if(token)headers.set('Authorization','Bearer '+token);
  let initializing=false,listing=false;try{const message=JSON.parse(init.body);initializing=message.method==='initialize';listing=message.method==='tools/list';if(initializing)negotiation.requested=message.params?.protocolVersion||null}catch{}
  const response=await undiciFetch(url,{...init,headers,dispatcher,redirect:'error',signal:AbortSignal.any([lifetime,...(init.signal?[init.signal]:[])])});
  if(initializing)negotiation.http_status=response.status;
  if(listing)catalogStatus=response.status;
  if(Number(response.headers.get('content-length')||0)>262144){await response.body?.cancel();throw Error('EXTERNAL_RESPONSE_TOO_LARGE')}
  let bytes=0,initialText='';const decoder=new TextDecoder();
  const stream=response.body?.pipeThrough(new TransformStream({transform(chunk,controller){
   bytes+=chunk.byteLength;if(bytes>262144)throw Error('EXTERNAL_RESPONSE_TOO_LARGE');
   if(initializing&&!negotiation.negotiated){initialText+=decoder.decode(chunk,{stream:true});for(const line of [initialText,...initialText.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim())]){try{const p=JSON.parse(line).result?.protocolVersion;if(typeof p==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p)){negotiation.negotiated=p;break}}catch{}}}
   controller.enqueue(chunk);
  }}));
  return new Response(stream||null,{status:response.status,statusText:response.statusText,headers:response.headers});
 };
 const client=new Client({name:'foundry-external-mcp',version:'1.0.0'});
 const close=async()=>{stop.abort();await client.close().catch(()=>{});await dispatcher.destroy().catch(()=>{})};
 try{
  await client.connect(new StreamableHTTPClientTransport(url,{fetch:guardedFetch,redirectPolicy:'same-origin'}));
  let cursor,tools=[],seen=new Set();
  for(let i=0;i<3;i++){const page=await client.listTools(cursor?{cursor}:undefined);tools.push(...page.tools);cursor=page.nextCursor;if(!cursor)break;if(seen.has(cursor))throw Error('EXTERNAL_CURSOR_LOOP');seen.add(cursor)}
  if(cursor)throw Error('EXTERNAL_CATALOG_TOO_LARGE');
  if(token&&[token,encodeURIComponent(token),JSON.stringify(token).slice(1,-1)].some(secret=>JSON.stringify(tools).includes(secret)))throw Error('EXTERNAL_CATALOG_CONTAINS_CREDENTIAL');
  if(inspectOnly)return {catalog:tools,negotiation:{...negotiation,catalog_http_status:catalogStatus},close};
  return {tools:externalCatalog(tools),run:async(name,args)=>{
   const result=await client.callTool({name,arguments:args});
   // Remote data is untrusted. Never persist or return an echoed credential.
   let json=JSON.stringify(result);if(json.length>64000)throw Error('EXTERNAL_RESULT_TOO_LARGE');
   if(token){for(const secret of new Set([token,encodeURIComponent(token),JSON.stringify(token).slice(1,-1)]))json=json.split(secret).join('[REDACTED]')}
   return JSON.parse(json);
  },close};
 }catch(e){await close();if(inspectOnly){const safe=Error('EXTERNAL_DISCOVERY_FAILED');safe.negotiation={...negotiation,catalog_http_status:catalogStatus};const known=String(e?.message||'');if(/^[A-Z_0-9]{3,100}$/.test(known))safe.message=known;throw safe}throw e}
}
async function credential(row){
 if(row.auth_kind==='none')return null;
 if(row.auth_kind==='bearer')return decryptUpstreamKey(row.token_cipher,row.id,new URL(row.endpoint).hostname);
 if(row.auth_kind==='oauth'&&outboundTargetAllowed(row.provider,row.endpoint))return outboundAccessToken(row.owner_id,row.provider);
 throw Error('EXTERNAL_AUTH_REQUIRED');
}
export async function listExternalSources(owner,query=q){
 const {rows}=await query('SELECT id,name,tools FROM external_mcp_sources WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100',[owner]);
 return rows.map(r=>({source:'external:'+r.id,name:r.name,tool_count:r.tools.length,kind:'external'}));
}
export async function openExternalSource(owner,source,signal,{query=q,open=openRemote,readCredential=credential}={}){
 if(!owner||!isExternalSource(source))throw Error('INVALID_EXTERNAL_SOURCE');
 const load=async()=>{const row=(await query('SELECT * FROM external_mcp_sources WHERE id=$1 AND owner_id=$2',[source.slice(9),owner])).rows[0];if(!row||row.owner_id!==owner)throw Error('EXTERNAL_SOURCE_NOT_FOUND');return row};
 const row=await load(),remote=await open(row.endpoint,await readCredential(row),signal);
 try{
  const current=new Map(remote.tools.map(t=>[t.name,t]));
  const selected=row.tools.map(t=>{const live=current.get(t.name);if(!live||live.contract!==t.contract)throw Error('EXTERNAL_CONTRACT_CHANGED');return live});
  return {tools:selected.map(({contract,...t})=>t),close:remote.close,run:async(name,args)=>{
   if(signal?.aborted)throw Error('CANCELLED');
   const next=await load();if(next.revision!==row.revision)throw Error('EXTERNAL_CONTRACT_CHANGED');
   const t=selected.find(x=>x.name===name);if(!t)throw Error('TOOL_NOT_ALLOWED');
   if(JSON.stringify(args||{}).length>30000)throw Error('INVALID_TOOL_ARGUMENTS');
   const parsed=managedParamSchema({name:'input',type:'object',required:true,schema:t.inputSchema}).safeParse(args);
   if(!parsed.success)throw Error('INVALID_TOOL_ARGUMENTS');
   const result=await remote.run(name,parsed.data);
   return {verified:result.isError!==true,result,source:'external:'+row.id,verification:'remote_mcp_result_not_independent_outcome'};
  }};
 }catch(e){await remote.close();throw e}
}
export function externalSourceRouter({auth}){
 const r=express.Router();
 const error=(res,e)=>res.status(400).json({error:/^[A-Z_0-9]{3,100}$/.test(e.message)?e.message:'EXTERNAL_MCP_UNAVAILABLE'});
 r.get('/api/external-mcp',auth,async(req,res)=>{res.set('Cache-Control','no-store');const {rows}=await q('SELECT id,name,endpoint,auth_kind,provider,tools,revision,created_at FROM external_mcp_sources WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100',[req.user.id]);res.json({sources:rows})});
 r.post('/api/external-mcp',auth,async(req,res)=>{
  let remote;
  try{
   const {name,endpoint,auth_kind='none',api_key,provider,selected_tools,expected_contract}=req.body||{},url=endpointURL(endpoint);
   if(typeof name!=='string'||!name.trim()||name.length>100||!['none','bearer','oauth'].includes(auth_kind))throw Error('INVALID_EXTERNAL_SOURCE');
   const id=randomUUID();let token=null,cipher=null;
   if(auth_kind==='bearer'){if(!allowedBearer(api_key))throw Error('EXTERNAL_AUTH_REQUIRED');token=api_key;cipher=encryptUpstreamKey(token,id,url.hostname)}
   else if(auth_kind==='oauth'){if(!outboundTargetAllowed(provider,url.href))throw Error('EXTERNAL_AUTH_HOST_MISMATCH');token=await outboundAccessToken(req.user.id,provider)}
   else if(api_key!==undefined||provider!==undefined)throw Error('INVALID_EXTERNAL_AUTH');
   remote=await openRemote(url.href,token,AbortSignal.timeout(30000));
   const contract=fingerprint(remote.tools);
   if(selected_tools===undefined)return res.json({discovered:true,tools:remote.tools,contract,execution_verified:false,note:'Read-only annotations are provider claims. Select only operations you authorize as reads.'});
   if(!Array.isArray(selected_tools)||!selected_tools.length||selected_tools.length>20||new Set(selected_tools).size!==selected_tools.length||expected_contract!==contract)throw Error('EXTERNAL_SELECTION_OR_CONTRACT_CHANGED');
   const tools=selected_tools.map(n=>remote.tools.find(t=>t.name===n));if(tools.some(t=>!t))throw Error('TOOL_NOT_ALLOWED');
   const saved=await q('INSERT INTO external_mcp_sources(id,owner_id,name,endpoint,auth_kind,provider,token_cipher,tools) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(owner_id,endpoint) DO NOTHING RETURNING id',[id,req.user.id,name.trim(),url.href,auth_kind,auth_kind==='oauth'?provider:null,cipher,JSON.stringify(tools)]);
   if(!saved.rowCount)throw Error('EXTERNAL_SOURCE_ALREADY_EXISTS');
   res.status(201).json({source:'external:'+id,tools:tools.map(t=>t.name),execution_verified:false});
  }catch(e){return error(res,e)}finally{await remote?.close()}
 });
 r.delete('/api/external-mcp/:id',auth,async(req,res)=>{if(!uuid.test(req.params.id))return res.status(400).json({error:'INVALID_EXTERNAL_SOURCE'});const x=await q('DELETE FROM external_mcp_sources WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);res.json({removed:x.rowCount===1})});
 return r;
}
