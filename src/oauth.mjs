import express from 'express';
import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {q,pool,ownedServer} from './db.mjs';
import {safeGet,validatedTarget,publicDispatcher} from './security.mjs';
import {fetch as undiciFetch} from 'undici';
import {decryptUpstreamKey} from './upstream.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const b64=b=>b.toString('base64url');
const githubTokenUrl='https://github.com/login/oauth/access_token';
const githubAuthUrl='https://github.com/login/oauth/authorize';
const getConfig=()=>{
 const clientId=process.env.GITHUB_OAUTH_CLIENT_ID||'';
 const secret=process.env.GITHUB_OAUTH_CLIENT_SECRET||'';
 const origin=process.env.PUBLIC_URL||'';
 const cipher=process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY||'';
 return {clientId,secret,origin,cipher,configured:!!(clientId&&secret&&/^https:\/\/[^/]+$/.test(origin)&&/^[0-9a-f]{64}$/i.test(cipher))};
};
// Operator-configured OAuth providers reuse the original account connection store.
const providerId=/^[a-z][a-z0-9_]{1,39}$/;
export function outboundProviders(env=process.env){
 const out=Object.create(null);let raw;
 try{raw=JSON.parse(env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON||'{}')}catch{return out}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 for(const [id,p] of Object.entries(raw).slice(0,30)){
  if(!providerId.test(id)||id==='github'||!p||typeof p!=='object')continue;
  try{
   const auth=validatedTarget(p.authorization_url),token=validatedTarget(p.token_url),api=validatedTarget(p.api_origin);
   if(auth.search||auth.hash||token.search||token.hash||api.pathname!=='/'||api.search||api.hash)continue;
   if(typeof p.client_id!=='string'||!p.client_id||p.client_id.length>300||typeof p.client_secret!=='string'||!p.client_secret||p.client_secret.length>6000||typeof p.scope!=='string'||!p.scope||p.scope.length>250||!['client_secret_post','client_secret_basic'].includes(p.token_auth_method||'client_secret_post'))continue;
   const revoke=p.revocation_url===undefined?null:validatedTarget(p.revocation_url);
   if(revoke&&(revoke.origin!==token.origin||revoke.search||revoke.hash||p.revocation_url.includes('#')))continue;
   const origin=env.PUBLIC_URL||'';
   if(!/^https:\/\/[^/]+$/.test(origin)||! /^[a-f0-9]{64}$/i.test(env.FOUNDRY_OAUTH_ENCRYPTION_KEY||''))continue;
   // Existing providers default to read-only. Write support requires provider-specific granted scopes.
   const writeScopes=Array.isArray(p.write_scopes)&&p.write_scopes.length<=20&&p.write_scopes.length>0&&p.write_scopes.every(s=>typeof s==='string'&&s.length<=250&&p.scope.split(/\s+/).includes(s))?[...new Set(p.write_scopes)]:[];
   out[id]={writeScopes,id,name:String(p.name||id).slice(0,100),authUrl:auth.href,tokenUrl:token.href,revocationUrl:revoke?.href??null,apiHost:api.hostname,clientId:p.client_id,secret:p.client_secret,scope:p.scope,authMethod:p.token_auth_method||'client_secret_post',origin,configured:true};
  }catch{}
 }
 return out;
}
export function outboundProvider(id){
 if(id==='github')return {...getConfig(),id,apiHost:'api.github.com',name:'GitHub',scope:'read:user',authUrl:githubAuthUrl,tokenUrl:githubTokenUrl};
 return outboundProviders()[id]||null;
}
function cipherContext(provider){
 if(provider==='github')return 'github';
 const cfg=outboundProvider(provider);
 if(!cfg)throw Error('OAUTH_PROVIDER_NOT_CONFIGURED');
 // Changes to credential destination or OAuth client require a new authorization.
 return provider+':'+hash(JSON.stringify([cfg.apiHost,cfg.tokenUrl,cfg.authUrl,cfg.clientId]));
}
export function outboundTargetAllowed(provider,target){
 const cfg=outboundProvider(provider);if(!cfg)return false;
 try{const u=validatedTarget(target);return u.hostname===cfg.apiHost}catch{return false}
}
export function outboundWriteAllowed(provider,tool,grantedScopes){
 const cfg=outboundProvider(provider);
 return !!(cfg?.configured&&cfg.writeScopes?.length&&['POST','PUT','PATCH','DELETE'].includes(tool?.method)&&tool.write_policy&&!tool.write_policy.readback_mode&&outboundTargetAllowed(provider,tool.url)&&outboundTargetAllowed(provider,tool.write_policy.readback_url)&&hasOutboundScopes(grantedScopes,cfg.writeScopes));
}
export function hasOutboundScopes(granted,required=[]){
 const scopes=new Set(String(granted||'').split(/\s+/).filter(Boolean));
 return required.every(s=>scopes.has(s));
}
function requireOutboundScopes(granted,required){
 if(!hasOutboundScopes(granted,required))throw Error('OAUTH_UPSTREAM_WRITE_SCOPE_REQUIRED');
}
async function postProvider(cfg,url,form,consume,request){
 const body=new URLSearchParams({...form,client_id:cfg.clientId});
 const headers={Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'};
 if(cfg.authMethod==='client_secret_basic'){
  body.delete('client_id');
  headers.Authorization='Basic '+Buffer.from(new URLSearchParams({v:cfg.clientId}).toString().slice(2)+':'+new URLSearchParams({v:cfg.secret}).toString().slice(2)).toString('base64');
 }else body.set('client_secret',cfg.secret);
 const dispatcher=request?null:await publicDispatcher(url);
 try{
  const response=await (request??undiciFetch)(url,{method:'POST',redirect:'error',headers,body,signal:AbortSignal.timeout(9000),...(dispatcher?{dispatcher}:{})});
  return await consume(response);
 }finally{if(dispatcher)await dispatcher.destroy()}
}
export async function exchangeOutbound(provider,form,request){
 if(provider==='github')return exchangeGithub(form);
 const cfg=outboundProvider(provider);if(!cfg?.configured)throw Error('OAUTH_PROVIDER_NOT_CONFIGURED');
 return postProvider(cfg,cfg.tokenUrl,form,async r=>{
 const data=await r.json().catch(()=>({}));
 if(!r.ok||data.error||typeof data.access_token!=='string'||! /^[A-Za-z0-9~+/_=.-]{10,6000}$/.test(data.access_token)||(data.token_type&&String(data.token_type).toLowerCase()!=='bearer'))throw Error('OAUTH_TOKEN_EXCHANGE_FAILED');
 return data;
 },request);
}

export async function revokeOutboundConnection(owner,provider,connection,request){
 const cfg=outboundProvider(provider);
 if(!cfg?.revocationUrl)return 'unsupported';
 if(!connection)return 'not_connected';
 try{
  let allAccepted=true;
  for(const [cipher,hint] of [[connection.refresh_cipher,'refresh_token'],[connection.access_cipher,'access_token']]){
   if(!cipher)continue;
   const token=decryptToken(cipher,owner,provider);
   const accepted=await postProvider(cfg,cfg.revocationUrl,{token,token_type_hint:hint},async response=>{
    await response.body?.cancel();
    return response.status===200;
   },request);
   if(!accepted)allAccepted=false;
  }
  return allAccepted?'accepted':'unconfirmed';
 }catch{return 'unconfirmed'}
}
function key(){
 const raw=process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY||'';
 if(!/^[a-f0-9]{64}$/i.test(raw))throw Error('OAUTH_KEY_NOT_CONFIGURED');
 return Buffer.from(raw,'hex');
}
export function encryptToken(value,accountId,provider='github'){
 if(typeof value!=='string'||!value||value.length>6000)throw Error('OAUTH_INVALID_SECRET');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);
 cipher.setAAD(Buffer.from(cipherContext(provider)+':'+accountId));
 const body=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return 'v1.'+b64(iv)+'.'+b64(cipher.getAuthTag())+'.'+b64(body);
}
export function decryptToken(payload,accountId,provider='github'){
 if(typeof payload!=='string')throw Error('OAUTH_INVALID_CIPHERTEXT');
 const bits=payload.split('.');
 if(bits.length!==4||bits[0]!=='v1')throw Error('OAUTH_INVALID_CIPHERTEXT');
 const iv=Buffer.from(bits[1],'base64url'),tag=Buffer.from(bits[2],'base64url'),body=Buffer.from(bits[3],'base64url');
 if(iv.length!==12||tag.length!==16||body.length>6500)throw Error('OAUTH_INVALID_CIPHERTEXT');
 const cipher=createDecipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(cipherContext(provider)+':'+accountId));cipher.setAuthTag(tag);
 return Buffer.concat([cipher.update(body),cipher.final()]).toString('utf8');
}
export function pkcePair(){
 const verifier=b64(randomBytes(32));const challenge=b64(createHash('sha256').update(verifier).digest());
 return {verifier,challenge};
}
export async function exchangeGithub(form){
 const cfg=getConfig();if(!cfg.configured)throw Error('OAUTH_PROVIDER_NOT_CONFIGURED');
 const body=new URLSearchParams({...form,client_id:cfg.clientId,client_secret:cfg.secret});
 const r=await fetch(githubTokenUrl,{method:'POST',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(9000)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||data.error||typeof data.access_token!=='string'||data.access_token.length<10||data.access_token.length>6000)throw Error('OAUTH_TOKEN_EXCHANGE_FAILED');
 return data;
}
async function saveConnection(id,tokens,provider='github') {
 const expires=tokens.expires_in?new Date(Date.now()+Number(tokens.expires_in)*1000):null;
 await q(`INSERT INTO oauth_connections(account_id,provider,access_cipher,refresh_cipher,scopes,expires_at)
 VALUES($1,$6,$2,$3,$4,$5)
 ON CONFLICT(account_id,provider) DO UPDATE SET access_cipher=excluded.access_cipher,
 refresh_cipher=excluded.refresh_cipher,scopes=excluded.scopes,expires_at=excluded.expires_at,updated_at=now()`,
 [id,encryptToken(tokens.access_token,id,provider),tokens.refresh_token?encryptToken(tokens.refresh_token,id,provider):null,
 String(tokens.scope??outboundProvider(provider)?.scope??'').slice(0,250),expires,provider]);
}
export function refreshedConnectionFields(tokens,current,ownerId,now=Date.now(),provider='github'){
 const seconds=Number(tokens.expires_in);
 if(tokens.expires_in!=null&&(!Number.isFinite(seconds)||seconds<=0))throw Error('OAUTH_INVALID_EXPIRY');
 return [encryptToken(tokens.access_token,ownerId,provider),
  tokens.refresh_token?encryptToken(tokens.refresh_token,ownerId,provider):current.refresh_cipher,
  String(tokens.scope??current.scopes??'').slice(0,250),
  tokens.expires_in==null?null:new Date(now+seconds*1000)];
}
export async function outboundAccessToken(ownerId,provider,requiredScopes=[],{exchange=exchangeOutbound}={}){
 const {rows}=await q("SELECT access_cipher,scopes,expires_at FROM oauth_connections WHERE account_id=$1 AND provider=$2",[ownerId,provider]);
 if(!rows.length)throw Error(provider==='github'?'GITHUB_CONNECTION_REQUIRED':'OAUTH_CONNECTION_REQUIRED');
 if(!rows[0].expires_at||new Date(rows[0].expires_at).getTime()>Date.now()+60000){requireOutboundScopes(rows[0].scopes,requiredScopes);return decryptToken(rows[0].access_cipher,ownerId,provider);}
 // Serialize refresh across instances so a rotated refresh token is never used twice.
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const locked=await client.query("SELECT access_cipher,refresh_cipher,scopes,expires_at FROM oauth_connections WHERE account_id=$1 AND provider=$2 FOR UPDATE",[ownerId,provider]);
  const current=locked.rows[0];
  if(!current)throw Error(provider==='github'?'GITHUB_CONNECTION_REQUIRED':'OAUTH_CONNECTION_REQUIRED');
  if(!current.expires_at||new Date(current.expires_at).getTime()>Date.now()+60000){
   requireOutboundScopes(current.scopes,requiredScopes);
   const access=decryptToken(current.access_cipher,ownerId,provider);
   await client.query('COMMIT');return access;
  }
  if(!current.refresh_cipher)throw Error(provider==='github'?'GITHUB_RECONNECT_REQUIRED':'OAUTH_RECONNECT_REQUIRED');
  const data=await exchange(provider,{grant_type:'refresh_token',refresh_token:decryptToken(current.refresh_cipher,ownerId,provider)});
  await client.query("UPDATE oauth_connections SET access_cipher=$2,refresh_cipher=$3,scopes=$4,expires_at=$5,updated_at=now() WHERE account_id=$1 AND provider=$6",[ownerId,...refreshedConnectionFields(data,current,ownerId,Date.now(),provider),provider]);
  await client.query('COMMIT');requireOutboundScopes(data.scope??current.scopes,requiredScopes);return data.access_token;
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
export const githubAccessToken=ownerId=>outboundAccessToken(ownerId,'github');
export async function guardedManagedGet(server,principal,target){
 const {rows}=await q('SELECT provider FROM server_oauth_bindings WHERE server_id=$1',[server.id]);
 if(!rows.length){
  const byok=await q('SELECT hostname,token_cipher,auth_scheme FROM server_upstream_keys WHERE server_id=$1',[server.id]);
  if(!byok.rowCount)return safeGet(target);
  if(server.visibility!=='private'||principal?.id!==server.owner_id)throw Error('UPSTREAM_KEY_OWNER_AUTH_REQUIRED');
  const {hostname,token_cipher,auth_scheme}=byok.rows[0],u=new URL(target);
  if(u.hostname.toLowerCase()!==hostname||u.protocol!=='https:')throw Error('UPSTREAM_KEY_HOST_MISMATCH');
  const key=decryptUpstreamKey(token_cipher,server.id,hostname);
  return safeGet(target,{authorization:'Bearer '+key,authorizedHost:hostname,authScheme:auth_scheme||'bearer'});
 }
 const provider=rows[0].provider,cfg=outboundProvider(provider);
 if(!cfg)throw Error('UNKNOWN_OAUTH_PROVIDER');
 if(server.visibility!=='private'||principal?.id!==server.owner_id)throw Error('OAUTH_OWNER_AUTH_REQUIRED');
 if(!outboundTargetAllowed(provider,target))throw Error('OAUTH_PROVIDER_HOST_MISMATCH');
 const access=await outboundAccessToken(server.owner_id,provider);
 return safeGet(target,{authorization:'Bearer '+access,authorizedHost:cfg.apiHost});
}
export function oauthRouter({auth}){
 const router=express.Router();
 const status=(req,res)=>res.status(503).json({error:'GITHUB_OAUTH_NOT_CONFIGURED',
    required:['GITHUB_OAUTH_CLIENT_ID','GITHUB_OAUTH_CLIENT_SECRET','FOUNDRY_OAUTH_ENCRYPTION_KEY','PUBLIC_URL']});
 router.get('/api/oauth/github/status',auth,async(req,res)=>{
  const {rows}=await q("SELECT scopes,expires_at,updated_at FROM oauth_connections WHERE account_id=$1 AND provider='github'",[req.user.id]);
  const bindings=await q("SELECT s.id,s.slug,s.name FROM server_oauth_bindings b JOIN servers s ON s.id=b.server_id WHERE s.owner_id=$1 AND b.provider='github'",[req.user.id]);
  res.json({provider:'github',configured:getConfig().configured,connected:rows.length>0,scopes:rows[0]?.scopes||'',expires_at:rows[0]?.expires_at||null,
   servers:bindings.rows,note:'Only private, owner-authenticated GET tools to api.github.com may use a connected token.'});
 });
 router.post('/api/oauth/github/start',auth,async(req,res)=>{
  const cfg=getConfig();if(!cfg.configured)return status(req,res);
  const {verifier,challenge}=pkcePair(),state=b64(randomBytes(32));
  const callback=cfg.origin+'/api/oauth/github/callback';
  await q("INSERT INTO oauth_flows(state_hash,account_id,provider,verifier_cipher,expires_at) VALUES($1,$2,'github',$3,now()+interval '10 minutes')",
    [hash(state),req.user.id,encryptToken(verifier,req.user.id)]);
  const url=new URL(githubAuthUrl);
  for(const [k,v] of Object.entries({client_id:cfg.clientId,redirect_uri:callback,scope:'read:user',state,code_challenge:challenge,code_challenge_method:'S256',allow_signup:'false'}))url.searchParams.set(k,v);
  res.json({authorize_url:url.href,expires_in_seconds:600,provider:'github',permissions_requested:'read:user'});
 });
 router.get('/api/oauth/github/callback',auth,async(req,res)=>{
  const cfg=getConfig();if(!cfg.configured)return status(req,res);
  const state=String(req.query.state||''),code=String(req.query.code||'');
  if(!/^[a-zA-Z0-9_-]{32,100}$/.test(state)||!code||code.length>500)return res.redirect(303,'/oauth?error=invalid_response');
  const flow=await q("DELETE FROM oauth_flows WHERE state_hash=$1 AND account_id=$2 AND provider='github' AND expires_at>now() RETURNING verifier_cipher",[hash(state),req.user.id]);
  if(!flow.rowCount)return res.redirect(303,'/oauth?error=expired_or_replayed');
  try{
   const verifier=decryptToken(flow.rows[0].verifier_cipher,req.user.id);
   const tokens=await exchangeGithub({code,redirect_uri:cfg.origin+'/api/oauth/github/callback',code_verifier:verifier});
   await saveConnection(req.user.id,tokens);
   res.setHeader('Cache-Control','no-store');
   return res.redirect(303,'/oauth?connected=1');
  }catch(e){console.error('github_oauth_callback_failed',e?.code||'TOKEN_EXCHANGE_ERROR');return res.redirect(303,'/oauth?error=exchange_failed');}
 });
 router.delete('/api/oauth/github',auth,async(req,res)=>{
  const c=await pool.connect();try{
   await c.query('BEGIN');
   await c.query(`UPDATE servers SET status='draft',updated_at=now()
      WHERE owner_id=$1 AND id IN (SELECT server_id FROM server_oauth_bindings WHERE provider='github')`,[req.user.id]);
   await c.query("DELETE FROM server_oauth_bindings USING servers WHERE server_oauth_bindings.server_id=servers.id AND servers.owner_id=$1 AND server_oauth_bindings.provider='github'",[req.user.id]);
   const out=await c.query("DELETE FROM oauth_connections WHERE account_id=$1 AND provider='github'",[req.user.id]);
   await c.query('COMMIT');
   res.json({disconnected:out.rowCount>0,endpoints_returned_to_draft:true,remote_github_revocation_required:true});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });
 router.post('/api/servers/:id/github-oauth',auth,async(req,res)=>{
  const server=await ownedServer(req.params.id,req.user.id);if(!server)return res.status(404).json({error:'SERVER_NOT_FOUND'});
  const {rows}=await q("SELECT 1 FROM oauth_connections WHERE account_id=$1 AND provider='github'",[req.user.id]);
  if(!rows.length)return res.status(409).json({error:'CONNECT_GITHUB_FIRST'});
  const conflict=await q("SELECT 1 FROM server_oauth_bindings WHERE server_id=$1 AND provider<>'github'",[server.id]);
  if(conflict.rowCount)return res.status(409).json({error:'CONFLICTING_UPSTREAM_AUTH'});
  const targets=await q('SELECT url FROM tools WHERE server_id=$1',[server.id]);
  if(targets.rows.some(t=>{try{return new URL(t.url).hostname!=='api.github.com';}catch{return true;}}))
    return res.status(400).json({error:'GITHUB_OAUTH_REQUIRES_API_GITHUB_COM_TOOLS'});
  const c=await pool.connect();try{
   await c.query('BEGIN');
   await c.query("UPDATE servers SET status='draft',visibility='private',updated_at=now() WHERE id=$1 AND owner_id=$2",[server.id,req.user.id]);
   await c.query("INSERT INTO server_oauth_bindings(server_id,provider) VALUES($1,'github') ON CONFLICT(server_id) DO NOTHING",[server.id]);
   await c.query('COMMIT');res.json({bound:true,server_id:server.id,status:'draft',visibility:'private',allowed_upstream_host:'api.github.com',requires_republish:true});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });
 router.delete('/api/servers/:id/github-oauth',auth,async(req,res)=>{
  const server=await ownedServer(req.params.id,req.user.id);if(!server)return res.status(404).json({error:'SERVER_NOT_FOUND'});
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const out=await c.query("DELETE FROM server_oauth_bindings WHERE server_id=$1 AND provider='github'",[server.id]);
   await c.query("UPDATE servers SET status='draft',updated_at=now() WHERE id=$1",[server.id]);
   await c.query('COMMIT');res.json({unbound:out.rowCount>0,status:'draft',requires_republish:true});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });

 // Existing GitHub routes remain unchanged; additional operator-configured providers use the same tables and credential lifecycle.
 router.get('/api/oauth/providers',auth,async(req,res)=>{
  const rows=(await q('SELECT provider,scopes,expires_at FROM oauth_connections WHERE account_id=$1',[req.user.id])).rows;
  const bindings=(await q('SELECT b.provider,s.id,s.name FROM server_oauth_bindings b JOIN servers s ON s.id=b.server_id WHERE s.owner_id=$1',[req.user.id])).rows;
  res.set('Cache-Control','no-store').json({providers:Object.values(outboundProviders()).map(p=>({id:p.id,name:p.name,api_host:p.apiHost,scope:p.scope,write_enabled:!!p.writeScopes.length,write_granted:!!p.writeScopes.length&&hasOutboundScopes(rows.find(r=>r.provider===p.id)?.scopes,p.writeScopes),authorization_origin:new URL(p.authUrl).origin,connected:rows.some(r=>r.provider===p.id),expires_at:rows.find(r=>r.provider===p.id)?.expires_at||null,servers:bindings.filter(b=>b.provider===p.id).map(b=>({id:b.id,name:b.name}))}))});
 });
 router.post('/api/oauth/providers/:provider/start',auth,async(req,res)=>{
  const id=req.params.provider,cfg=outboundProviders()[id];if(!cfg)return res.status(404).json({error:'OAUTH_PROVIDER_NOT_CONFIGURED'});
  const {verifier,challenge}=pkcePair(),state=b64(randomBytes(32)),callback=cfg.origin+'/api/oauth/providers/'+id+'/callback';
  await q("INSERT INTO oauth_flows(state_hash,account_id,provider,verifier_cipher,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[hash(state),req.user.id,id,encryptToken(verifier,req.user.id,id)]);
  const url=new URL(cfg.authUrl);for(const [k,v] of Object.entries({response_type:'code',client_id:cfg.clientId,redirect_uri:callback,scope:cfg.scope,state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(k,v);
  res.set('Cache-Control','no-store').json({authorize_url:url.href,provider:id,permissions_requested:cfg.scope,expires_in_seconds:600});
 });
 router.get('/api/oauth/providers/:provider/callback',auth,async(req,res)=>{
  const id=req.params.provider,cfg=outboundProviders()[id];if(!cfg)return res.status(404).json({error:'OAUTH_PROVIDER_NOT_CONFIGURED'});
  const state=String(req.query.state||''),code=String(req.query.code||'');
  if(!/^[a-zA-Z0-9_-]{32,100}$/.test(state))return res.redirect(303,'/oauth?error=invalid_response');
  const flow=await q("DELETE FROM oauth_flows WHERE state_hash=$1 AND account_id=$2 AND provider=$3 AND expires_at>now() RETURNING verifier_cipher",[hash(state),req.user.id,id]);
  if(!flow.rowCount)return res.redirect(303,'/oauth?error=expired_or_replayed');
  if(req.query.error||!code||code.length>2000)return res.redirect(303,'/oauth?error=authorization_denied');
  try{const tokens=await exchangeOutbound(id,{grant_type:'authorization_code',code,redirect_uri:cfg.origin+'/api/oauth/providers/'+id+'/callback',code_verifier:decryptToken(flow.rows[0].verifier_cipher,req.user.id,id)});await saveConnection(req.user.id,tokens,id);res.set('Cache-Control','no-store');return res.redirect(303,'/oauth?provider_connected='+encodeURIComponent(id))}
  catch{return res.redirect(303,'/oauth?error=exchange_failed')}
 });
 router.post('/api/servers/:id/outbound-oauth',auth,async(req,res)=>{
  const id=req.body?.provider,cfg=outboundProviders()[id];if(!cfg)return res.status(404).json({error:'OAUTH_PROVIDER_NOT_CONFIGURED'});
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const server=(await c.query('SELECT id FROM servers WHERE id=$1 AND owner_id=$2 FOR UPDATE',[req.params.id,req.user.id])).rows[0];
   if(!server){await c.query('ROLLBACK');return res.status(404).json({error:'SERVER_NOT_FOUND'})}
   const connected=(await c.query('SELECT scopes FROM oauth_connections WHERE account_id=$1 AND provider=$2',[req.user.id,id])).rows[0];
   const tools=(await c.query('SELECT method,url,write_policy FROM tools WHERE server_id=$1',[server.id])).rows;
   const conflicts=(await c.query('SELECT 1 FROM server_upstream_keys WHERE server_id=$1 UNION ALL SELECT 1 FROM server_oauth_bindings WHERE server_id=$1 AND provider<>$2',[server.id,id])).rowCount;
   if(!connected||conflicts||!tools.length||tools.some(t=>!outboundTargetAllowed(id,t.url)||(t.method!=='GET'&&!outboundWriteAllowed(id,t,connected?.scopes)))){await c.query('ROLLBACK');return res.status(409).json({error:'OAUTH_BINDING_REQUIRES_CONNECTION_AND_AUTHORIZED_MATCHING_TOOLS'})}
   await c.query("UPDATE servers SET status='draft',visibility='private',updated_at=now() WHERE id=$1",[server.id]);
   await c.query('INSERT INTO server_oauth_bindings(server_id,provider) VALUES($1,$2) ON CONFLICT(server_id) DO NOTHING',[server.id,id]);
   await c.query('COMMIT');res.json({bound:true,server_id:server.id,status:'draft',visibility:'private',allowed_upstream_host:cfg.apiHost,requires_republish:true});
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 });
 router.delete('/api/oauth/providers/:provider',auth,async(req,res)=>{
  const id=req.params.provider;if(!providerId.test(id)||id==='github')return res.status(400).json({error:'INVALID_PROVIDER'});
  let connection;
  const c=await pool.connect();try{await c.query('BEGIN');
   await c.query("UPDATE servers SET status='draft',updated_at=now() WHERE owner_id=$1 AND id IN (SELECT server_id FROM server_oauth_bindings WHERE provider=$2)",[req.user.id,id]);
   await c.query('DELETE FROM server_oauth_bindings USING servers WHERE server_oauth_bindings.server_id=servers.id AND servers.owner_id=$1 AND server_oauth_bindings.provider=$2',[req.user.id,id]);
   await c.query('DELETE FROM oauth_flows WHERE account_id=$1 AND provider=$2',[req.user.id,id]);
   const out=await c.query('DELETE FROM oauth_connections WHERE account_id=$1 AND provider=$2 RETURNING access_cipher,refresh_cipher',[req.user.id,id]);
   await c.query('COMMIT');
   connection=out.rows[0];
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
  const remote=connection?await revokeOutboundConnection(req.user.id,id,connection):'not_connected';
  res.json({disconnected:!!connection,endpoints_returned_to_draft:true,
   remote_revocation:remote,remote_revocation_required:!!connection&&remote!=='accepted'});
 });
 return router;
}
