import assert from 'node:assert/strict';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {q} from './db.mjs';
const base='https://mcp-foundry-web-production.up.railway.app';
const origin='https://sina-founder-os-staging-staging.up.railway.app';
const route='/api/v1/operator/strategic-missions/M02-SINA-AUTONOMY';
const resource=base+'/mcp/authorized',slug='founder-m02-operator',tool='get_founder_m02';
export async function commissionFounderOperator(){
 const email=process.env.FOUNDRY_COMMISSION_F_OWNER_EMAIL,password=process.env.FOUNDRY_COMMISSION_F_OWNER_PASSWORD,token=process.env.FOUNDRY_COMMISSION_F_UPSTREAM_TOKEN;
 assert.ok(email&&email.endsWith('@noetfield.invalid')&&password?.length>=24&&token?.length>=40,'Commission configuration missing');
 const existing=await q('SELECT s.id,s.owner_id,a.email FROM servers s JOIN accounts a ON a.id=s.owner_id WHERE s.slug=$1',[slug]);
 if(existing.rowCount){assert.equal(existing.rows[0].email,email,'Existing slug has another owner');console.log(JSON.stringify({event:'founder_operator_commission_already_exists',server_id:existing.rows[0].id}));return;}
 let cookie,server,registered=false;const keys=[],clients=[];let stage='deployment';
 async function request(path,method='GET',body,form=false,auth=true){
  return fetch(base+path,{method,redirect:'manual',headers:{...(auth&&cookie?{cookie}:{}),...(body!==undefined?{'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})},...(body!==undefined?{body:form?new URLSearchParams(body):JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 }
 async function api(path,method='GET',body){
  const r=await request(path,method,body);const data=await r.json();if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(r.ok,path+' '+r.status+' '+(data.error||''));return data;
 }
 async function original(path,secret=token,method='GET'){
  const r=await fetch(origin+path,{method,redirect:'error',headers:{...(secret?{Authorization:'Bearer '+secret}:{}),...(method==='POST'?{'content-type':'application/json'}:{})},...(method==='POST'?{body:'{}'}:{}),signal:AbortSignal.timeout(15000)});return {status:r.status,data:await r.json()};
 }
 async function connect(path,secret){const c=new Client({name:'founder-operation-clean-sdk',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});clients.push(c);await c.connect(new StreamableHTTPClientTransport(new URL(base+path),{requestInit:{headers:{Authorization:'Bearer '+secret}}}));return c;}
 async function key(){const k=await api('/api/keys','POST',{label:'Commission F operational acceptance',scopes:['managed:invoke'],expires_in_seconds:600});keys.push(k.key.id);return k;}
 async function invoke(c,name,args){const r=await c.callTool({name,arguments:args});assert.ok(!r.isError,'Original handler invocation failed');assert.equal(r.structuredContent.status,200);const payload=JSON.parse(r.content[0].text);assert.ok(payload.result);return payload;}
 async function authorize(clientId,decision){
  const redirect_uri='http://127.0.0.1:18765/callback',verifier=randomBytes(32).toString('base64url'),state=randomUUID(),challenge=createHash('sha256').update(verifier).digest('base64url');
  const query=new URLSearchParams({client_id:clientId,redirect_uri,resource,scope:'managed:invoke',state,response_type:'code',code_challenge:challenge,code_challenge_method:'S256'});
  const consent=await request('/oauth/authorize?'+query);assert.equal(consent.status,200);
  const nonce=(await consent.text()).match(/name="nonce" value="([A-Za-z0-9_-]+)"/)?.[1];assert.ok(nonce);
  const answer=await request('/oauth/authorize','POST',{nonce,decision},true);assert.equal(answer.status,303);const redirect=new URL(answer.headers.get('location'));assert.equal(redirect.searchParams.get('state'),state);
  if(decision==='deny'){assert.equal(redirect.searchParams.get('error'),'access_denied');return;}
  const code=redirect.searchParams.get('code');assert.ok(code);
  const exchange=await request('/oauth/token','POST',{grant_type:'authorization_code',client_id:clientId,code,code_verifier:verifier,redirect_uri,resource},true,false);assert.equal(exchange.status,200);return exchange.json();
 }
 try{
  // Do not create a record until this deployment is serving the actual public endpoint.
  let status;for(let i=0;i<20;i++){try{status=await api('/api/status');if(status.deployment.git_sha===process.env.RAILWAY_GIT_COMMIT_SHA)break;}catch{}await new Promise(r=>setTimeout(r,2000));}
  if(process.env.RAILWAY_GIT_COMMIT_SHA)assert.equal(status?.deployment.git_sha,process.env.RAILWAY_GIT_COMMIT_SHA);
  stage='original_identity';const ident=await original('/api/v1/operator/session');
  assert.equal(ident.status,200,'Scoped original identity unavailable');assert.equal(ident.data.client_id,'mcp-foundry-operator');assert.deepEqual(ident.data.permissions,['missions:read']);assert.deepEqual(ident.data.project_ids,['noetfield-founder-os-integration']);
  assert.equal((await original('/api/v1/bootstrap')).status,401);assert.equal((await original(route+'/advance',token,'POST')).status,403);assert.equal((await original(route,null)).status,401);
  const independent=await original(route);assert.equal(independent.status,200);assert.ok(independent.data.result);
  stage='provision';const acct=await api('/api/auth/register','POST',{email,password});registered=true;
  server=(await api('/api/servers','POST',{name:'Founder OS M02 Operator',slug,description:'Private scoped read of the original Founder OS M02 strategic mission.'})).server;
  await api('/api/servers/'+server.id+'/tools','POST',{name:tool,description:'Read the existing M02 strategic mission from the original Founder OS operator handler.',method:'GET',url:origin+route,params:[]});
  await api('/api/servers/'+server.id+'/upstream-key','POST',{upstream_origin:origin,api_key:token});await api('/api/servers/'+server.id+'/publish','POST',{visibility:'private'});
  stage='bearer';const k=await key(),c=await connect('/mcp/'+slug,k.secret);assert.ok((await c.listTools()).tools.some(t=>t.name===tool));const payload=await invoke(c,tool,{});
  assert.equal(payload.operator.client_id,ident.data.client_id);assert.equal(payload.result.mission_id,independent.data.result.mission_id);
  await api('/api/keys/'+k.key.id,'DELETE');let denied=false;try{const r=await c.callTool({name:tool,arguments:{}});denied=!!r.isError;}catch{denied=true;}assert.ok(denied);
  const k2=await key(),c2=await connect('/mcp/'+slug,k2.secret);await invoke(c2,tool,{});await api('/api/keys/'+k2.key.id,'DELETE');
  stage='oauth';const reg=await request('/oauth/register','POST',{redirect_uris:['http://127.0.0.1:18765/callback'],token_endpoint_auth_method:'none',client_name:'Founder operator clean SDK'},false,false);assert.equal(reg.status,201);const clientId=(await reg.json()).client_id;
  await authorize(clientId,'deny');const grant=await authorize(clientId,'allow'),oc=await connect('/mcp/authorized',grant.access_token);
  assert.ok((await oc.listTools()).tools.some(t=>t.name==='invoke_owned_read_tool'));
  const args={server_id:server.id,tool_name:tool,arguments_json:'{}'};const viaOAuth=await invoke(oc,'invoke_owned_read_tool',args);assert.equal(viaOAuth.result.mission_id,payload.result.mission_id);
  const revoked=await request('/oauth/revoke','POST',{client_id:clientId,token:grant.refresh_token},true,false);assert.equal(revoked.status,200);
  let oauthDenied=false;try{const r=await oc.callTool({name:'invoke_owned_read_tool',arguments:args});oauthDenied=!!r.isError;}catch{oauthDenied=true;}assert.ok(oauthDenied);
  const later=await authorize(clientId,'allow'),nc=await connect('/mcp/authorized',later.access_token);await invoke(nc,'invoke_owned_read_tool',args);assert.equal((await request('/oauth/revoke','POST',{client_id:clientId,token:later.refresh_token},true,false)).status,200);
  stage='readback';const direct=await original(route);assert.equal(direct.status,200);assert.equal(direct.data.result.mission_id,payload.result.mission_id);
  const evidence=await api('/api/servers/'+server.id+'/diagnostics');const receipts=evidence.recent.filter(x=>x.tool_name===tool&&x.success);assert.ok(receipts.length>=4);
  console.log(JSON.stringify({event:'founder_operator_commission_pass',commit:status.deployment.git_sha,account_id:acct.account.id,server_id:server.id,endpoint:base+'/mcp/'+slug,original_handler:origin+route,mission:payload.result.mission_id??'M02-SINA-AUTONOMY',tool,http:200,operator:ident.data.client_id,scopes:ident.data.permissions,project:ident.data.project_ids[0],upstream_denials:[401,403,401],readback_match:true,body_sha256:createHash('sha256').update(JSON.stringify(payload.result)).digest('hex'),receipt_ids:receipts.map(x=>x.id),bearer_revoked_denied:denied,oauth_revoked_denied:oauthDenied,subsequent_authorized:true,private:true,credential_expires:ident.data.expires_at}));
 }catch(e){
  // Never print credentials, response bodies or assertion diffs. Remove only this invocation's newly created account.
  if(registered){for(const id of keys)await api('/api/keys/'+id,'DELETE').catch(()=>{});await api('/api/account','DELETE',{password}).catch(()=>{});}
  throw Error('COMMISSION_F_STAGE_'+stage+':'+(e?.code||e?.name||'ERROR'));
 }finally{for(const c of clients)await c.close().catch(()=>{});}
}
