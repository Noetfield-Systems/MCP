import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
const resource=base+'/mcp/authorized',redirect_uri='http://127.0.0.1:18765/callback',password='Conformance!'+randomUUID();
let cookie,client,registered;
async function req(path,method='GET',body,form=false,authCookie=false){
 const r=await fetch(base+path,{method,redirect:'manual',headers:{...(body?{'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{}),...(authCookie&&cookie?{cookie}:{})},...(body?{body:form?new URLSearchParams(body):JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});return r;
}
async function connect(access){const c=new Client({name:'inbound-oauth-acceptance',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});await c.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+access}}}));return c;}
async function identity(c){const v=await c.callTool({name:'get_authenticated_identity',arguments:{}});assert.ok(!v.isError);return v.structuredContent||JSON.parse(v.content[0].text);}
async function authorize(clientId,scope,decision='allow'){
 const verifier=randomBytes(32).toString('base64url'),state=randomUUID(),challenge=createHash('sha256').update(verifier).digest('base64url');
 const query=new URLSearchParams({client_id:clientId,redirect_uri,resource,scope,state,response_type:'code',code_challenge:challenge,code_challenge_method:'S256'});
 const consent=await req('/oauth/authorize?'+query,'GET',undefined,false,true);assert.equal(consent.status,200);
 const html=await consent.text(),nonce=html.match(/name="nonce" value="([A-Za-z0-9_-]+)"/)?.[1];assert.ok(nonce);
 const answer=await req('/oauth/authorize','POST',{nonce,decision},true,true);assert.equal(answer.status,303);
 const redirect=new URL(answer.headers.get('location'));assert.equal(redirect.searchParams.get('state'),state);assert.equal(redirect.searchParams.get('iss'),base);
 if(decision==='deny'){assert.equal(redirect.searchParams.get('error'),'access_denied');return;}
 const code=redirect.searchParams.get('code');assert.ok(code);return {grant_type:'authorization_code',client_id:clientId,code,code_verifier:verifier,redirect_uri,resource};
}
try{
 const status=await (await req('/api/status')).json();const expected=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.FOUNDRY_EXPECTED_SHA||process.env.GITHUB_SHA;if(expected)assert.equal(status.deployment.git_sha,expected,'exact live application-source commit');
 const denied=await fetch(resource,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2026-07-28',capabilities:{},clientInfo:{name:'clean',version:'1'}}})});assert.equal(denied.status,401);assert.match(denied.headers.get('www-authenticate'),/resource_metadata/);
 const meta=await (await req('/.well-known/oauth-protected-resource/mcp/authorized')).json();assert.equal(meta.resource,resource);
 const as=await (await req('/.well-known/oauth-authorization-server')).json();assert.ok(as.code_challenge_methods_supported.includes('S256'));
 const bad=await req('/oauth/register','POST',{redirect_uris:['https://unrelated.invalid/callback'],token_endpoint_auth_method:'none'});assert.equal(bad.status,400);
 const reg=await req('/oauth/register','POST',{redirect_uris:[redirect_uri],token_endpoint_auth_method:'none',client_name:'Clean OAuth SDK acceptance'});assert.equal(reg.status,201);const clientId=(await reg.json()).client_id;
 const signup=await req('/api/auth/register','POST',{email:'oauth-'+randomUUID()+'@foundry.invalid',password});assert.equal(signup.status,201);registered=true;cookie=signup.headers.get('set-cookie').split(';')[0];const owner=(await signup.json()).account;
 await authorize(clientId,'builder:read','deny');
 const grant=await authorize(clientId,'builder:read builder:write managed:invoke');
 const wrong=await req('/oauth/token','POST',{...grant,resource:base+'/mcp/foundry'},true);assert.equal(wrong.status,400);
 const exchange=await req('/oauth/token','POST',grant,true);assert.equal(exchange.status,200);const tokens=await exchange.json();assert.ok(tokens.access_token&&tokens.refresh_token);
 const replay=await req('/oauth/token','POST',grant,true);assert.ok(replay.status>=400);
 client=await connect(tokens.access_token);const id=await identity(client);assert.equal(id.account_id,owner.id);assert.deepEqual(id.scopes,['builder:read','builder:write','managed:invoke']);
 const slug='oauth-'+randomUUID().slice(0,12);const result=await client.callTool({name:'create_server',arguments:{name:'OAuth receipt',slug,description:'Temporary actual OAuth acceptance'}});assert.ok(!result.isError);const record=result.structuredContent.server;
 const independent=await req('/api/servers/'+record.id,'GET',undefined,false,true);assert.equal(independent.status,200);assert.equal((await independent.json()).server.id,record.id);
 const added=await client.callTool({name:'add_readonly_tool',arguments:{server_id:record.id,name:'max_hn_item',description:'Real Hacker News item maximum',url:'https://hacker-news.firebaseio.com/v0/maxitem.json',params:[]}});assert.ok(!added.isError);
 const metadata=await client.callTool({name:'update_server',arguments:{server_id:record.id,description:'Updated through the OAuth authenticated Builder'}});assert.ok(!metadata.isError);
 const toolUpdate=await client.callTool({name:'update_server_tool',arguments:{server_id:record.id,tool_id:added.structuredContent.tool.id,description:'Real Hacker News item maximum (revised)'}});assert.ok(!toolUpdate.isError);
 const validation=await client.callTool({name:'validate_server',arguments:{server_id:record.id}});assert.ok(!validation.isError);assert.equal(validation.structuredContent.valid,true);
 const liveTest=await client.callTool({name:'test_readonly_tool',arguments:{server_id:record.id,tool_name:'max_hn_item',arguments_json:'{}'}});assert.ok(!liveTest.isError);assert.equal(liveTest.structuredContent.ok,true);assert.ok(Number(liveTest.structuredContent.response)>0);
 const pub=await client.callTool({name:'publish_server',arguments:{server_id:record.id,visibility:'private'}});assert.ok(!pub.isError);
 if(new URL(base).hostname==='mcp.noetfield.com'){
  const names=(await client.listTools()).tools.map(t=>t.name);
  for(const name of ['inspect_owned_server','test_readonly_tool','validate_server','update_server','update_server_tool','run_mcp_verification_checks','accept_mcp_contract_baseline'])assert.ok(names.includes(name),'OAuth Builder missing '+name);
  assert.ok(!names.includes('invoke_owned_read_tool'),'submitted directory contract must remain unchanged');
  const inspected=await client.callTool({name:'inspect_owned_server',arguments:{server_id:record.id}});assert.ok(!inspected.isError);assert.equal(inspected.structuredContent.configuration.get_operations,1);
  const keyResponse=await req('/api/keys','POST',{label:'Disposable native acceptance',scopes:['managed:invoke'],expires_in_seconds:3600},false,true);assert.equal(keyResponse.status,201);
  const {secret}=await keyResponse.json();
  const native=new Client({name:'canonical-managed-read-acceptance',version:'1.0.0'});
  try{await native.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp/'+slug),{requestInit:{headers:{Authorization:'Bearer '+secret}}}));const read=await native.callTool({name:'max_hn_item',arguments:{}});assert.ok(!read.isError);assert.ok(Number(read.content[0].text)>0);}finally{await native.close();}
 }else{
  const owned=await client.callTool({name:'list_owned_read_tools',arguments:{}});assert.ok(owned.structuredContent.servers.some(s=>s.server_id===record.id));
  const read=await client.callTool({name:'invoke_owned_read_tool',arguments:{server_id:record.id,tool_name:'max_hn_item',arguments_json:'{}'}});assert.ok(!read.isError);assert.ok(Number(read.content[0].text)>0);
 }
 const wrongResource=await fetch(base+'/mcp/foundry',{method:'POST',headers:{Authorization:'Bearer '+tokens.access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});assert.equal(wrongResource.status,401);
 const refresh=await req('/oauth/token','POST',{grant_type:'refresh_token',client_id:clientId,resource,refresh_token:tokens.refresh_token},true);assert.equal(refresh.status,200);const next=await refresh.json();assert.ok(next.access_token&&next.refresh_token);
 await client.close();client=await connect(next.access_token);assert.equal((await identity(client)).account_id,owner.id);
 const list=await client.callTool({name:'list_my_servers',arguments:{}});assert.ok(list.structuredContent.servers.some(s=>s.id===record.id));
 const revoked=await req('/oauth/revoke','POST',{client_id:clientId,token:next.refresh_token},true);assert.equal(revoked.status,200);
 const after=await fetch(resource,{method:'POST',headers:{Authorization:'Bearer '+next.access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});assert.equal(after.status,401);
 const again=await req('/oauth/token','POST',{grant_type:'refresh_token',client_id:clientId,resource,refresh_token:next.refresh_token},true);assert.ok(again.status>=400);
 console.log(JSON.stringify({result:'PASS',commit:status.deployment.git_sha,resource,client:'official Node MCP SDK',protocol:client.getProtocolEra?.(),dcr:true,consent_denial:true,pkce:true,code_replay_denied:true,audience_denied:true,write_readback:true,published_managed_read:true,refresh:true,revocation:true,server_id:record.id,native_chatgpt:false}));
}finally{if(client)await client.close().catch(()=>{});if(registered){const cleanup=await req('/api/account','DELETE',{password},false,true);assert.equal(cleanup.status,200);console.log('OAUTH_FIXTURE_ACCOUNT_DELETED');}}
