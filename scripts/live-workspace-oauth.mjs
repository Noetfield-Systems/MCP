import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
const base='https://mcp.noetfield.com',resource=base+'/mcp/google-workspace',prefix='/oauth/google-workspace',issuer=base+prefix,redirect_uri='http://127.0.0.1:18765/callback';
const password='Workspace-QA!'+randomUUID(),email='workspace-oauth-'+randomUUID()+'@foundry.invalid';
let cookie,registered=false,client;
const req=(path,method='GET',body,form=false,session=false,bearer)=>fetch(base+path,{method,redirect:'manual',headers:{...(body?{'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{}),...(session&&cookie?{cookie}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),accept:'application/json, text/event-stream'},...(body?{body:form?new URLSearchParams(body):JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
const rpc={jsonrpc:'2.0',id:1,method:'tools/list',params:{}};
async function openClient(access){const c=new Client({name:'workspace-native-oauth-acceptance',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});await c.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+access}}}));return c}
async function consent(clientId,scope,decision='allow',testCrossResource=false){
 const verifier=randomBytes(32).toString('base64url'),state=randomUUID(),challenge=createHash('sha256').update(verifier).digest('base64url');
 const query=new URLSearchParams({client_id:clientId,redirect_uri,resource,scope,state,response_type:'code',code_challenge:challenge,code_challenge_method:'S256'});
 const res=await req(prefix+'/authorize?'+query,'GET',undefined,false,true);
 if(scope!=='google-workspace:read'){assert.equal(res.status,303);assert.equal(new URL(res.headers.get('location')).searchParams.get('error'),'invalid_request');return}
 assert.equal(res.status,200);const nonce=(await res.text()).match(/name="nonce" value="([A-Za-z0-9_-]+)"/)?.[1];assert.ok(nonce);
 if(testCrossResource){const wrong=await req('/oauth/authorize','POST',{nonce,decision},true,true);assert.equal(wrong.status,400)}
 const answer=await req(prefix+'/authorize','POST',{nonce,decision},true,true);assert.equal(answer.status,303);
 const u=new URL(answer.headers.get('location'));assert.equal(u.searchParams.get('state'),state);assert.equal(u.searchParams.get('iss'),issuer);
 if(decision==='deny'){assert.equal(u.searchParams.get('error'),'access_denied');return}
 const code=u.searchParams.get('code');assert.ok(code);return {grant_type:'authorization_code',client_id:clientId,code,code_verifier:verifier,redirect_uri,resource}
}
try{
 const status=await (await req('/api/status')).json();const expected=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.FOUNDRY_EXPECTED_SHA||process.env.GITHUB_SHA;if(expected)assert.equal(status.deployment.git_sha,expected);
 const denied=await req('/mcp/google-workspace','POST',rpc);assert.equal(denied.status,401);assert.match(denied.headers.get('www-authenticate'),/oauth-protected-resource\/mcp\/google-workspace/);
 const metadata=await (await req('/.well-known/oauth-protected-resource/mcp/google-workspace')).json();assert.equal(metadata.resource,resource);assert.deepEqual(metadata.authorization_servers,[issuer]);assert.deepEqual(metadata.scopes_supported,['google-workspace:read']);
 const as=await (await req('/.well-known/oauth-authorization-server/oauth/google-workspace')).json();assert.equal(as.issuer,issuer);assert.equal(as.token_endpoint,base+prefix+'/token');assert.deepEqual(as.scopes_supported,['google-workspace:read']);
 const reg=await req(prefix+'/register','POST',{redirect_uris:[redirect_uri],token_endpoint_auth_method:'none',client_name:'Workspace OAuth SDK acceptance'});assert.equal(reg.status,201);const id=(await reg.json()).client_id;
 const signup=await req('/api/auth/register','POST',{email,password});assert.equal(signup.status,201);registered=true;cookie=signup.headers.get('set-cookie').split(';')[0];
 await consent(id,'builder:write');await consent(id,'google-workspace:read','deny');
 const grant=await consent(id,'google-workspace:read','allow',true);
 const wrong=await req(prefix+'/token','POST',{...grant,resource:base+'/mcp/authorized'},true);assert.equal(wrong.status,400);
  const wrongVerifier=await req(prefix+'/token','POST',{...grant,code_verifier:randomBytes(32).toString('base64url')},true);assert.equal(wrongVerifier.status,400);
 // oauth2-server consumes the authorization code even on a wrong PKCE verifier.
 // Assert this security property, then perform a fresh, genuinely authorized flow.
 const burned=await req(prefix+'/token','POST',grant,true);assert.equal(burned.status,400);
 const freshGrant=await consent(id,'google-workspace:read','allow');
 const exchanged=await req(prefix+'/token','POST',freshGrant,true);assert.equal(exchanged.status,200);const tokens=await exchanged.json();assert.ok(tokens.access_token&&tokens.refresh_token);
 assert.equal((await req(prefix+'/token','POST',freshGrant,true)).status,400);
 client=await openClient(tokens.access_token);const list=await client.listTools();assert.ok(list.tools.some(t=>t.name==='google_workspace_list_connections'));assert.ok(list.tools.some(t=>t.name==='google_workspace_read'));
 const connection=await client.callTool({name:'google_workspace_list_connections',arguments:{}});assert.equal(connection.isError===true,false);assert.equal(connection.structuredContent.connection,null);
 const blocked=await client.callTool({name:'google_workspace_read',arguments:{service:'tasks',tool:'list_task_lists',arguments_json:'{}'}});assert.equal(blocked.isError,true);
 const wrongAudience=await req('/mcp/authorized','POST',rpc,false,false,tokens.access_token);assert.equal(wrongAudience.status,401);
 const rotated=await req(prefix+'/token','POST',{grant_type:'refresh_token',client_id:id,resource,refresh_token:tokens.refresh_token},true);assert.equal(rotated.status,200);const next=await rotated.json();assert.ok(next.access_token&&next.refresh_token);
 await client.close();client=await openClient(next.access_token);assert.equal((await client.callTool({name:'google_workspace_list_connections',arguments:{}})).structuredContent.connection,null);
 assert.equal((await req(prefix+'/revoke','POST',{client_id:id,token:next.refresh_token},true)).status,200);
 assert.equal((await req('/mcp/google-workspace','POST',rpc,false,false,next.access_token)).status,401);
 assert.ok((await req(prefix+'/token','POST',{grant_type:'refresh_token',client_id:id,resource,refresh_token:next.refresh_token},true)).status>=400);
 const manual=await req('/api/keys','POST',{label:'Workspace compatibility QA',scopes:['google-workspace:read'],expires_in_seconds:600},false,true);assert.equal(manual.status,201);const secret=(await manual.json()).secret;
 await client.close();client=await openClient(secret);assert.ok((await client.listTools()).tools.some(t=>t.name==='google_workspace_read'));
 console.log('WORKSPACE_NATIVE_OAUTH_RESOURCE_PKCE_REFRESH_REVOKE_AND_MANUAL_COMPATIBILITY_PASS_NO_GOOGLE_PROVIDER_ACCESS');
}finally{if(client)await client.close().catch(()=>{});if(registered){assert.equal((await req('/api/account','DELETE',{password},false,true)).status,200);console.log('WORKSPACE_OAUTH_FIXTURE_DELETED')}}
