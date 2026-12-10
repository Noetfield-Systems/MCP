import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {expectedProductionSourceSha} from './production-source-sha.mjs';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
const suffix=randomUUID().slice(0,12),fixtures=[],clients=[];
async function api(path,{method='GET',cookie,body}={}){
 const r=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(14000)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function account(label){
 const password='Conformance!'+randomUUID();
 const r=await api('/api/auth/register',{method:'POST',body:{email:'agent-'+label+'-'+suffix+'@foundry.invalid',password}});
 assert.ok([200,201].includes(r.status));const a={cookie:r.cookie,password,id:r.data.account.id};fixtures.push(a);return a;
}
async function key(a,scopes,seconds=3600){
 const r=await api('/api/keys',{method:'POST',cookie:a.cookie,body:{label:'Scoped external acceptance',scopes,expires_in_seconds:seconds}});
 assert.equal(r.status,201);assert.deepEqual(r.data.key.scopes,scopes);assert.ok(r.data.key.expires_at);return r.data;
}
async function client(path,secret){
 const c=new Client({name:'foundry-scoped-remote-acceptance',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
 clients.push(c);await c.connect(new StreamableHTTPClientTransport(new URL(base+path),{requestInit:{headers:secret?{Authorization:'Bearer '+secret}:{}}}));return c;
}
async function reject(path,secret,status,error){
 const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...(secret?{Authorization:'Bearer '+secret}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2026-07-28',capabilities:{},clientInfo:{name:'authorization-probe',version:'1'}}}),signal:AbortSignal.timeout(10000)});
 assert.equal(r.status,status);assert.equal((await r.json()).error,error);
}
async function deniedTool(c,name,args){
 let response;
 try{response=await c.callTool({name,arguments:args});}
 catch(e){assert.match(String(e.message),/tool|permission|scope|unauthoriz|403|401|invalid/i);return;}
 assert.equal(response.isError,true,'unauthorized tool call must fail');
}
async function call(c,name,args={}){
 const r=await c.callTool({name,arguments:args});assert.ok(!r.isError,JSON.stringify(r.content));return r.structuredContent||JSON.parse(r.content[0].text);
}
try{
 const status=await api('/api/status');
 const expected=expectedProductionSourceSha();assert.equal(status.data.deployment.git_sha,expected,'wait for exact deployed source commit');
 const pub=await client('/mcp/foundry');const names=(await pub.listTools()).tools.map(t=>t.name);
 assert.ok(names.includes('search_servers'));assert.ok(!names.includes('create_server'));await call(pub,'search_servers',{query:'agent-conformance'});
 await reject('/mcp/foundry','fdy_invalid',401,'MCP_INVALID_CREDENTIALS');
 const owner=await account('owner'),other=await account('other');
 const grant=await key(owner,['builder:read','builder:write','managed:invoke']);
 const reader=await key(owner,['builder:read']),outsider=await key(other,['builder:read','managed:invoke']);
 const c=await client('/mcp/foundry',grant.secret),ro=await client('/mcp/foundry',reader.secret),cross=await client('/mcp/foundry',outsider.secret);
 const identity=await call(c,'get_authenticated_identity');assert.equal(identity.key_id,grant.key.id);assert.deepEqual(identity.scopes,grant.key.scopes);
 const list=(await ro.listTools()).tools.map(t=>t.name);assert.ok(list.includes('list_my_servers'));assert.ok(!list.includes('create_server'));
 const args={name:'Scoped acceptance '+suffix,slug:'agent-'+suffix,description:'Disposable private remote conformance'};
 await deniedTool(pub,'create_server',args);
 await deniedTool(ro,'create_server',args);
 assert.ok(!(await call(ro,'list_my_servers')).servers.some(s=>s.slug===args.slug),'direct denied calls created no state');
 const invalidGrant=await api('/api/keys',{method:'POST',cookie:owner.cookie,body:{scopes:['admin'],expires_in_seconds:3600}});
 assert.equal(invalidGrant.status,400);assert.equal(invalidGrant.data.error,'INVALID_KEY_SCOPES');
 const created=(await call(c,'create_server',args)).server;assert.ok(created.id);
 const duplicate=await c.callTool({name:'create_server',arguments:args});assert.equal(duplicate.isError,true);assert.equal(duplicate.structuredContent.code,'DUPLICATE_REQUEST');
 const readback=await api('/api/servers/'+created.id,{cookie:owner.cookie});assert.equal(readback.status,200);assert.equal(readback.data.server.id,created.id);
 assert.equal((await call(ro,'list_my_servers')).servers.filter(s=>s.id===created.id).length,1);
 assert.ok(!(await call(cross,'list_my_servers')).servers.some(s=>s.id===created.id));
 const forbidden=await cross.callTool({name:'get_server_usage',arguments:{server_id:created.id}});assert.equal(forbidden.isError,true);assert.equal(forbidden.structuredContent.code,'NOT_FOUND_OR_FORBIDDEN');
 const addArgs={server_id:created.id,name:'max_hn_item',description:'Actual Hacker News maximum item',url:'https://hacker-news.firebaseio.com/v0/maxitem.json',params:[]};
 await call(c,'add_readonly_tool',addArgs);
 const duplicateTool=await c.callTool({name:'add_readonly_tool',arguments:addArgs});
 assert.equal(duplicateTool.isError,true);assert.equal(duplicateTool.structuredContent.code,'DUPLICATE_REQUEST');
 await call(c,'publish_server',{server_id:created.id,visibility:'private'});
 const path='/mcp/'+args.slug;
 await reject(path,null,401,'MCP_API_KEY_REQUIRED');await reject(path,outsider.secret,401,'MCP_API_KEY_REQUIRED');await reject(path,reader.secret,403,'MCP_INSUFFICIENT_SCOPE');
 const managed=await client(path,grant.secret);assert.ok((await managed.listTools()).tools.some(t=>t.name==='max_hn_item'));
 const value=await managed.callTool({name:'max_hn_item',arguments:{}});assert.ok(!value.isError);assert.ok(Number(value.content[0].text)>0);
 const evidence=await api('/api/servers/'+created.id+'/diagnostics',{cookie:owner.cookie});assert.equal(evidence.status,200);assert.ok(evidence.data.recent.some(t=>t.tool_name==='max_hn_item'&&t.success));
 const expiry=await key(owner,['builder:read'],1);await new Promise(r=>setTimeout(r,1500));await reject('/mcp/foundry',expiry.secret,401,'MCP_INVALID_CREDENTIALS');
 const revoked=await api('/api/keys/'+grant.key.id,{method:'DELETE',cookie:owner.cookie});assert.equal(revoked.data.revoked,true);
 await reject('/mcp/foundry',grant.secret,401,'MCP_INVALID_CREDENTIALS');await reject(path,grant.secret,401,'MCP_INVALID_CREDENTIALS');
 await deniedTool(c,'list_my_servers',{});await deniedTool(managed,'max_hn_item',{});
 console.log(JSON.stringify({result:'PASS',commit:status.data.deployment.git_sha,endpoint:base+'/mcp/foundry',protocol:c.getProtocolEra?.(),public_discovery:true,scoped_identity:true,duplicate_rejected:true,duplicate_tool_rejected:true,direct_denial_no_mutation:true,invalid_grant_rejected:true,existing_client_revoked:true,tenant_isolation:true,private_upstream:true,independent_readback:true,expiry:true,revocation:true,server_id:created.id,test_fixture:true}));
}finally{
 for(const c of clients)await c.close().catch(()=>{});
 for(const a of fixtures){const r=await api('/api/account',{method:'DELETE',cookie:a.cookie,body:{password:a.password}});assert.equal(r.data.deleted,true);console.log('SCOPED_TEST_FIXTURE_DELETED');}
}
