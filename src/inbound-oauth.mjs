import express from 'express';
import OAuth2Server from '@node-oauth/oauth2-server';
import {randomUUID} from 'node:crypto';
import {q,sessionAccount} from './db.mjs';
import {token,sha} from './security.mjs';

const origin=()=>String(process.env.PUBLIC_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
export const brandedOAuthOrigin='https://mcp.noetfield.com';
const legacyOAuthHost='mcp-foundry-web-production.up.railway.app';
// Existing clients can retain the old AS endpoints. Only the exact branded audience can select this compatibility path.
export function foundryOAuthRoute(host,path,method,resource){
 if(host==='mcp.noetfield.com')return 'branded';
 if(host===legacyOAuthHost&&resource===oauthResource(true)&&((method==='GET'&&path==='/oauth/authorize')||(method==='POST'&&['/oauth/authorize','/oauth/token','/oauth/revoke'].includes(path))))return 'legacy-branded';
 return 'legacy';
}

const foundryOrigin=(branded=false)=>branded?brandedOAuthOrigin:origin();
export const oauthResource=(branded=false)=>foundryOrigin(branded)+'/mcp/authorized';
// A resource-less request is supported only for the configured, registered OpenAI callback.
export async function implicitOpenAIResource({host,path,method,params},query=q,configured=process.env.FOUNDRY_OPENAI_PLUGIN_REDIRECT_URI){
 const p=params||{},audience=oauthResource(true);
 if(!['mcp.noetfield.com',legacyOAuthHost].includes(host)||p.resource!==undefined||typeof configured!=='string'||!/^https:\/\/chatgpt\.com(?:\/connector_platform_oauth_redirect|\/connector\/oauth\/[a-zA-Z0-9_-]{1,180})$/.test(configured)||typeof p.client_id!=='string'||!p.client_id||p.client_id.length>256)return;
 const authorize=method==='GET'&&path==='/oauth/authorize';
 const exchange=method==='POST'&&path==='/oauth/token';
 const revoke=method==='POST'&&path==='/oauth/revoke';
 if(!authorize&&!exchange&&!revoke)return;
 if(authorize&&p.redirect_uri!==configured)return;
 const client=await query('SELECT 1 FROM inbound_oauth_clients WHERE id=$1 AND $2=ANY(redirect_uris)',[p.client_id,configured]);
 if(!client.rows.length)return;
 if(authorize)return audience;
 const validToken=v=>typeof v==='string'&&v.length>0&&v.length<=512;
 let grant;
 if(exchange&&p.grant_type==='authorization_code'&&p.redirect_uri===configured&&validToken(p.code)){
  grant=await query('SELECT 1 FROM inbound_oauth_codes WHERE code_hash=$1 AND client_id=$2 AND redirect_uri=$3 AND resource=$4 AND expires_at>now()',[sha(p.code),p.client_id,configured,audience]);
 }else if(exchange&&p.grant_type==='refresh_token'&&validToken(p.refresh_token)){
  grant=await query('SELECT 1 FROM api_keys WHERE oauth_refresh_hash=$1 AND oauth_client_id=$2 AND oauth_resource=$3 AND revoked_at IS NULL AND oauth_refresh_expires_at>now()',[sha(p.refresh_token),p.client_id,audience]);
 }else if(revoke&&validToken(p.token)){
  grant=await query('SELECT 1 FROM api_keys WHERE (token_hash=$1 OR oauth_refresh_hash=$1) AND oauth_client_id=$2 AND oauth_resource=$3 AND revoked_at IS NULL',[sha(p.token),p.client_id,audience]);
 }
 if(grant?.rows.length)return audience;
}
const metadataPath='/.well-known/oauth-protected-resource/mcp/authorized';
export const oauthChallenge=(branded=false)=> 'Bearer resource_metadata="'+foundryOrigin(branded)+metadataPath+'"';
export const OAUTH_SCOPES=Object.freeze(['builder:read','builder:write','managed:invoke']);
export const WORKSPACE_OAUTH_SCOPES=Object.freeze(['google-workspace:read']);
export const workspaceOAuthResource=()=> 'https://mcp.noetfield.com/mcp/google-workspace';
const workspaceMetadataPath='/.well-known/oauth-protected-resource/mcp/google-workspace';
export const workspaceOAuthChallenge=()=> 'Bearer resource_metadata="https://mcp.noetfield.com'+workspaceMetadataPath+'", scope="google-workspace:read"';
export function allowedRedirect(value){
 try{
  const u=new URL(value);
  if(u.username||u.password||u.hash||u.search)return false;
  if(u.protocol==='https:'&&!u.port){
   if(u.hostname==='chatgpt.com')return u.pathname==='/connector_platform_oauth_redirect'||/^\/connector\/oauth\/[a-zA-Z0-9_-]{1,180}$/.test(u.pathname);
   if(u.hostname==='claude.ai')return u.pathname==='/api/mcp/auth_callback';
  }
  return u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname)&&!!u.port&&u.pathname==='/callback';
 }catch{return false;}
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function inboundOAuthRouter({workspace=false,branded=false,legacyIssuer=false}={}){
 const prefix=workspace?'/oauth/google-workspace':'/oauth';
 const origin=workspace?()=> 'https://mcp.noetfield.com/oauth/google-workspace':()=>foundryOrigin(branded&&!legacyIssuer);
 const endpoint=workspace?()=> 'https://mcp.noetfield.com'+prefix:()=>origin()+prefix;
 const oauthResource=workspace?workspaceOAuthResource:()=>foundryOrigin(branded)+'/mcp/authorized';
 // Log only reason codes, not identifiers, request values, credentials, or tokens.
 const diagnostic=(stage,reason)=>console.warn(JSON.stringify({event:'foundry_inbound_oauth',stage,reason,route:workspace?'workspace':legacyIssuer?'legacy-branded':branded?'branded':'legacy'}));
 const metadataPath=workspace?workspaceMetadataPath:'/.well-known/oauth-protected-resource/mcp/authorized';
 const scopesSupported=workspace?WORKSPACE_OAUTH_SCOPES:OAUTH_SCOPES;
 const defaults=workspace?WORKSPACE_OAUTH_SCOPES:['builder:read'];
function scopesOf(s){const a=Array.isArray(s)?s:typeof s==='string'&&s.trim()?s.trim().split(/\s+/):defaults;return a.length&&a.every(v=>scopesSupported.includes(v))?[...new Set(a)]:null;}
const clientOf=r=>({id:r.id,type:'public',redirectUris:r.redirect_uris,grants:['authorization_code','refresh_token']});
const model={
 async getClient(id,secret){
  if(secret||typeof id!=='string')return null;
  const r=(await q('SELECT * FROM inbound_oauth_clients WHERE id=$1',[id])).rows[0];return r?clientOf(r):null;
 },
 async validateScope(_user,_client,scope){return scopesOf(scope)||false;},
 async saveAuthorizationCode(code,client,user){
  await q('INSERT INTO inbound_oauth_codes(code_hash,account_id,client_id,redirect_uri,scopes,challenge,resource,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[sha(code.authorizationCode),user.id,client.id,code.redirectUri,code.scope,code.codeChallenge,oauthResource(),code.expiresAt]);
  return {...code,client,user};
 },
 async getAuthorizationCode(raw){
  const r=(await q('SELECT * FROM inbound_oauth_codes WHERE code_hash=$1 AND resource=$2 AND expires_at>now()',[sha(raw),oauthResource()])).rows[0];if(!r)return null;
  return {authorizationCode:raw,expiresAt:r.expires_at,redirectUri:r.redirect_uri,scope:r.scopes,codeChallenge:r.challenge,codeChallengeMethod:'S256',client:{id:r.client_id},user:{id:r.account_id}};
 },
 async revokeAuthorizationCode(code){return (await q('DELETE FROM inbound_oauth_codes WHERE code_hash=$1',[sha(code.authorizationCode)])).rowCount===1;},
 async generateAccessToken(){return 'fdy_'+token();},
 async generateRefreshToken(){return 'fdr_'+token();},
 async saveToken(t,client,user){
  await q('INSERT INTO api_keys(id,owner_id,token_hash,prefix,label,scopes,expires_at,oauth_resource,oauth_client_id,oauth_refresh_hash,oauth_refresh_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[randomUUID(),user.id,sha(t.accessToken),t.accessToken.slice(0,12),'OAuth client '+client.id.slice(0,12),t.scope,t.accessTokenExpiresAt,oauthResource(),client.id,t.refreshToken?sha(t.refreshToken):null,t.refreshTokenExpiresAt||null]);
  return {...t,client,user};
 },
 async getRefreshToken(raw){
  const r=(await q('SELECT * FROM api_keys WHERE oauth_refresh_hash=$1 AND oauth_resource=$2 AND revoked_at IS NULL AND oauth_refresh_expires_at>now()',[sha(raw),oauthResource()])).rows[0];if(!r)return null;
  return {refreshToken:raw,refreshTokenExpiresAt:r.oauth_refresh_expires_at,scope:r.scopes,client:{id:r.oauth_client_id},user:{id:r.owner_id}};
 },
 async revokeToken(t){return (await q('UPDATE api_keys SET revoked_at=now() WHERE oauth_refresh_hash=$1 AND revoked_at IS NULL',[sha(t.refreshToken)])).rowCount===1;}
};
const engine=new OAuth2Server({model,accessTokenLifetime:3600,refreshTokenLifetime:workspace?2592000:604800,authorizationCodeLifetime:300,requirePKCE:true,enablePlainPKCE:false,requireClientAuthentication:{authorization_code:false,refresh_token:false},alwaysIssueNewRefreshToken:true});
const {Request,Response}=OAuth2Server;
function page(res,html){res.set('Cache-Control','no-store');res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Foundry authorization</title><body><main><h1>Authorize MCP Foundry</h1>'+html+'</main></body></html>');}
function error(res,status,code){return res.status(status).json({error:code});}
function redirect(res,uri,state,errorCode){const u=new URL(uri);u.searchParams.set('state',state);u.searchParams.set('iss',origin());if(errorCode)u.searchParams.set('error',errorCode);return res.redirect(303,u.href);}
 const r=express.Router();
 // Canonical resource and issuer are stable across hosting providers.
 if(workspace)r.use([prefix,metadataPath,'/.well-known/oauth-authorization-server/oauth/google-workspace'],(req,res,next)=>{if(req.get('host')!=='mcp.noetfield.com')return res.status(400).json({error:'use_canonical_domain'});next()});
 const form=express.urlencoded({extended:false,limit:'12kb'});
 r.get(workspace?metadataPath:[metadataPath,'/.well-known/oauth-protected-resource'],(_req,res)=>res.json({resource:oauthResource(),authorization_servers:[origin()],scopes_supported:scopesSupported,bearer_methods_supported:['header']}));
 r.get(workspace?'/.well-known/oauth-authorization-server/oauth/google-workspace':'/.well-known/oauth-authorization-server',(_req,res)=>res.json({issuer:origin(),authorization_endpoint:endpoint()+'/authorize',token_endpoint:endpoint()+'/token',registration_endpoint:endpoint()+'/register',revocation_endpoint:endpoint()+'/revoke',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],revocation_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:scopesSupported,authorization_response_iss_parameter_supported:true}));
 r.post(prefix+'/register',async(req,res)=>{
  const b=req.body||{},uris=b.redirect_uris;
  if(!Array.isArray(uris)||uris.length<1||uris.length>3||!uris.every(allowedRedirect)|| (b.token_endpoint_auth_method&&b.token_endpoint_auth_method!=='none')|| (b.grant_types&&(!Array.isArray(b.grant_types)||b.grant_types.some(v=>!['authorization_code','refresh_token'].includes(v))))|| (b.response_types&&(!Array.isArray(b.response_types)||b.response_types.some(v=>v!=='code'))))return error(res,400,'invalid_client_metadata');
  const id='mcp_'+token(),name=String(b.client_name||'External MCP client').slice(0,100);
  await q('INSERT INTO inbound_oauth_clients(id,redirect_uris,name) VALUES($1,$2,$3)',[id,uris,name]);
  res.status(201).json({client_id:id,client_name:name,redirect_uris:uris,token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});
 });
 r.get(prefix+'/authorize',async(req,res)=>{
  const b=req.query;const c=typeof b.client_id==='string'?(await q('SELECT * FROM inbound_oauth_clients WHERE id=$1',[b.client_id])).rows[0]:null;
  if(!c||typeof b.redirect_uri!=='string'||!c.redirect_uris.includes(b.redirect_uri)){diagnostic('authorize',!c?'unknown_client':'redirect_mismatch');return res.status(400).json({error:'invalid_request',error_description:'Client registration or redirect URI does not match.'});}
  if(typeof b.state!=='string'||!b.state||b.state.length>4096){diagnostic('authorize','invalid_state');return res.status(400).json({error:'invalid_request',error_description:'Missing or invalid OAuth state.'});}
  const scopes=scopesOf(b.scope);
  const requestedResource=b.resource===undefined&&branded&&!workspace?req.foundryImplicitResource:b.resource;
  const reason=!scopes?'invalid_scope':b.response_type!=='code'?'invalid_response_type':requestedResource!==oauthResource()?(typeof requestedResource==='undefined'?'resource_missing':'resource_mismatch'):b.code_challenge_method!=='S256'||typeof b.code_challenge!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(b.code_challenge)?'invalid_pkce':null;
  if(reason){diagnostic('authorize',reason);return redirect(res,b.redirect_uri,b.state,'invalid_request');}
  const session=await sessionAccount(req);
  if(!session)return page(res,'<p>Sign in to your existing Foundry account to review this connection.</p><form id="oauth-login" method="post" action="/api/auth/login"><label>Email <input name="email" type="email" autocomplete="username" required></label><label>Password <input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Sign in</button></form><div class="identity-providers" data-identity-providers hidden><a data-provider="google" class="identity-provider" hidden><span class="identity-google" aria-hidden="true">G</span> Continue with Google</a><a data-provider="github" class="identity-provider" hidden><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.08c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.73 1.16 1.73 1.16 1 1.72 2.64 1.22 3.28.93.1-.73.39-1.22.71-1.5-2.5-.28-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.16-3.02-.12-.28-.5-1.43.11-2.98 0 0 .95-.3 3.1 1.15A10.8 10.8 0 0 1 12 6.18c.96 0 1.91.13 2.81.38 2.15-1.45 3.1-1.15 3.1-1.15.61 1.55.23 2.7.11 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.04.76 2.1v3.07c0 .3.2.65.77.54A11.25 11.25 0 0 0 12 .75Z"/></svg> Continue with GitHub</a><span class="identity-divider">or continue with email</span></div><div class="identity-passwordless"><button type="button" class="identity-provider" data-passkey-login hidden>Sign in with a passkey</button><button type="button" class="identity-show" data-email-kind="login" hidden>Email me a sign-in link</button><button type="button" class="identity-show" data-email-kind="reset" hidden>Forgot password?</button><p data-passwordless-status class="identity-error" role="status"></p></div><p id="oauth-login-status" data-auth-error role="status"></p><link rel="stylesheet" href="/identity.css"><script type="module" src="/identity.js"></script><script src="/oauth-consent.js" defer></script>');
  const nonce=token();
  const request={client_id:c.id,redirect_uri:b.redirect_uri,state:b.state,scope:scopes.join(' '),response_type:'code',code_challenge:b.code_challenge,code_challenge_method:'S256',resource:oauthResource()};
  await q("INSERT INTO inbound_oauth_consents(nonce_hash,account_id,session_hash,request,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes')",[sha(nonce),session.account.id,session.sessionHash,JSON.stringify(request)]);
  await q('DELETE FROM inbound_oauth_consents WHERE expires_at<=now()');
  await q('DELETE FROM inbound_oauth_codes WHERE expires_at<=now()');
  return page(res,'<p>Account: '+esc(session.account.email)+'</p><p>Client: '+esc(c.name)+'</p><p>Redirect: '+esc(b.redirect_uri)+'</p><p>Requested permissions: '+esc(scopes.join(', '))+'</p><p>'+(workspace?'This client can read only Google services you separately authorize in Foundry. It cannot change Google data.':'This connection grants access only to your Foundry workspace. It does not grant Founder OS authority.')+'</p><form method="post" action="'+prefix+'/authorize"><input type="hidden" name="nonce" value="'+nonce+'">'+(legacyIssuer?'<input type="hidden" name="resource" value="'+esc(oauthResource())+'">':'')+'<button name="decision" value="allow">Authorize</button> <button name="decision" value="deny">Deny</button></form>');
 });
 r.post(prefix+'/authorize',form,async(req,res)=>{
  const session=await sessionAccount(req);if(!session)return error(res,401,'login_required');
  if(!['allow','deny'].includes(req.body?.decision)||typeof req.body?.nonce!=='string'||req.body.nonce.length>128)return error(res,400,'invalid_request');
  const row=(await q('DELETE FROM inbound_oauth_consents WHERE nonce_hash=$1 AND account_id=$2 AND session_hash=$3 AND request->>\'resource\'=$4 AND expires_at>now() RETURNING request',[sha(req.body.nonce),session.account.id,session.sessionHash,oauthResource()])).rows[0];if(!row)return error(res,400,'invalid_request');
  const b=row.request;
  if(req.body.decision==='deny')return redirect(res,b.redirect_uri,b.state,'access_denied');
  const response=new Response();
  try{
   await engine.authorize(new Request({headers:req.headers,method:'POST',query:{},body:b}),response,{authenticateHandler:{handle:async()=>session.account},requirePKCE:true});
   const u=new URL(response.headers.location);u.searchParams.set('iss',origin());return res.redirect(303,u.href);
  }catch(e){
   if(response.headers?.location){const u=new URL(response.headers.location);u.searchParams.set('iss',origin());return res.redirect(303,u.href);}
   return error(res,400,'invalid_request');
  }
 });
 r.post(prefix+'/token',form,async(req,res)=>{
  res.set('Cache-Control','no-store');res.set('Pragma','no-cache');
  const b={...req.body};
  if(b.resource===undefined&&branded&&!workspace&&req.foundryImplicitResource===oauthResource())b.resource=req.foundryImplicitResource;
  if(b.resource!==oauthResource()||!['authorization_code','refresh_token'].includes(b.grant_type)||req.get('authorization')||b.client_secret){diagnostic('token',b.resource!==oauthResource()?'resource_mismatch':'invalid_grant_or_client_auth');return error(res,400,'invalid_request');}
  if(b.grant_type==='authorization_code'&&(!/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier||'')||!b.redirect_uri))return error(res,400,'invalid_request');
  const response=new Response();
  try{await engine.token(new Request({headers:req.headers,method:'POST',query:{},body:b}),response);return res.status(200).json(response.body);}
  catch(e){diagnostic('token','exchange_rejected');return res.status(response.status>=400&&response.status<500?response.status:400).json({error:response.body?.error||'invalid_grant'});}
 });
 r.post(prefix+'/revoke',form,async(req,res)=>{
  res.set('Cache-Control','no-store');
  const b=req.body||{};if(typeof b.token!=='string'||b.token.length>512||typeof b.client_id!=='string')return error(res,400,'invalid_request');
  await q('UPDATE api_keys SET revoked_at=now() WHERE oauth_client_id=$1 AND oauth_resource=$2 AND (token_hash=$3 OR oauth_refresh_hash=$3) AND revoked_at IS NULL',[b.client_id,oauthResource(),sha(b.token)]);
  res.status(200).end();
 });
 return r;
}
