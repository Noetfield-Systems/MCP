import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const password='Conformance!'+randomUUID(),tag=randomUUID().slice(0,12);let cookie,client,reader,registered;
async function api(path,method='GET',body,bearer){const r=await fetch(base+path,{method,headers:{...(cookie&&!bearer?{cookie}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
async function ok(path,method='GET',body,bearer){const r=await api(path,method,body,bearer);assert.ok(r.status>=200&&r.status<300,path+' '+r.status+' '+(r.data.error||''));return r.data;}
async function key(scopes){return (await ok('/api/keys','POST',{label:'Managed write test',scopes,expires_in_seconds:3600})).secret;}
async function connect(slug,key){const c=new Client({name:'write-receipt-client',version:'1.0.0'});await c.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp/'+slug),{requestInit:{headers:{Authorization:'Bearer '+key}}}));return c;}
async function invoke(c,name,args){const out=await c.callTool({name,arguments:args});assert.ok(!out.isError,JSON.stringify(out.content));return out.structuredContent;}
try{
 const s=await ok('/api/status');const expected=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.FOUNDRY_EXPECTED_SHA||process.env.GITHUB_SHA;if(expected)assert.equal(s.deployment.git_sha,expected);assert.equal(s.features.private_upstream_key_configured,true,'configured existing BYOK encryption');
 const signup=await api('/api/auth/register','POST',{email:'write-'+tag+'@foundry.invalid',password});assert.equal(signup.status,201);cookie=signup.cookie;registered=true;
 const target=(await ok('/api/servers/from-template','POST',{template_id:'hacker_news'})).server;
 const proxy=(await ok('/api/servers','POST',{name:'Write acceptance '+tag,slug:'write-'+tag})).server;
 const upstream=await key(['studio:server:read:'+target.id,'studio:server:edit:'+target.id,'studio:server:publish:'+target.id,'studio:server:unpublish:'+target.id]);
 const targetUrl=base+'/api/servers/'+target.id;
 const rename={name:'rename_record',description:'Rename this disposable original server',method:'PATCH',url:targetUrl,params:[{name:'name',in:'body',type:'string',required:true},{name:'description',in:'body',type:'string',required:true}],write_policy:{side_effect:'internal_write',idempotency:'required',readback_url:targetUrl,readback_pointer:'/server/name',expected_arg:'name'}};
 const publish={name:'publish_record',description:'Publish this disposable server privately',method:'POST',url:targetUrl+'/publish',params:[{name:'visibility',in:'body',type:'string',required:true}],write_policy:{side_effect:'internal_write',idempotency:'required',readback_url:targetUrl,readback_pointer:'/server/status',expected_value:'published'}};
 const replace={...rename,name:'replace_record',description:'Replace this disposable server profile',method:'PUT'};
 const unpublish={name:'remove_publication',description:'Delete the private publication of this disposable server',method:'DELETE',url:targetUrl+'/publish',params:[],write_policy:{side_effect:'internal_write',idempotency:'required',readback_url:targetUrl,readback_pointer:'/server/status',expected_value:'draft'}};
 const read={name:'read_record',description:'Read the disposable server and its current state',method:'GET',url:targetUrl,params:[]};
 for(const tool of [rename,publish,replace,unpublish,read])await ok('/api/servers/'+proxy.id+'/tools','POST',tool);
 await ok('/api/servers/'+proxy.id+'/upstream-key','POST',{upstream_origin:base,api_key:upstream});
 const bad=await api('/api/servers/'+proxy.id+'/publish','POST',{visibility:'public'});assert.ok(bad.status>=400);
 await ok('/api/servers/'+proxy.id+'/publish','POST',{visibility:'private'});
 const scope=name=>'managed:write:'+proxy.id+':'+name;
 const credential=await key(['managed:invoke',scope('rename_record'),scope('publish_record'),scope('replace_record'),scope('remove_publication')]);
 const readOnly=await key(['managed:invoke']);reader=await connect(proxy.slug,readOnly);assert.ok(!(await reader.listTools()).tools.some(t=>t.name==='rename_record'));
 assert.equal((await api('/api/servers/'+proxy.id,'PATCH',{name:'forbidden'},upstream)).status,403,'upstream key confined to exact target');
 client=await connect(proxy.slug,credential);
 const tools=(await client.listTools()).tools;assert.ok(tools.some(t=>t.name==='rename_record'&&t.annotations?.readOnlyHint===false));
 const args={name:'Verified '+tag,description:'Disposable acceptance',request_id:randomUUID()};
 const receipt=await invoke(client,'rename_record',args);assert.equal(receipt.verified,true);
 const duplicate=await invoke(client,'rename_record',args);assert.equal(duplicate.receipt_id,receipt.receipt_id);assert.equal(duplicate.replayed,true);
 const conflict=await client.callTool({name:'rename_record',arguments:{...args,name:'Conflict'}});assert.equal(conflict.isError,true);
 const actual=await ok('/api/servers/'+target.id);assert.equal(actual.server.name,args.name);assert.equal(actual.server.status,'draft');
 const second=await invoke(client,'publish_record',{visibility:'private',request_id:randomUUID()});assert.equal(second.verified,true);
 const readback=await ok('/api/servers/'+target.id);assert.equal(readback.server.status,'published');assert.equal(readback.server.visibility,'private');
 const newName='Replaced '+tag;
 const put=await invoke(client,'replace_record',{name:newName,description:'Disposable replacement',request_id:randomUUID()});assert.equal(put.verified,true);assert.equal((await ok('/api/servers/'+target.id)).server.name,newName);
 const readResult=await client.callTool({name:'read_record',arguments:{}});assert.ok(!readResult.isError);assert.equal(JSON.parse(readResult.content[0].text).server.name,newName);
 const del=await invoke(client,'remove_publication',{request_id:randomUUID()});assert.equal(del.verified,true);const deleted=await ok('/api/servers/'+target.id);assert.equal(deleted.server.status,'draft');assert.equal(deleted.server.published_snapshot,null);
 const unavailable=await fetch(base+'/mcp/'+target.slug,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});assert.equal(unavailable.status,404);
 console.log(JSON.stringify({result:'PASS',commit:s.deployment.git_sha,methods:['GET','POST','PUT','PATCH','DELETE'],patch_receipt:receipt.receipt_id,post_receipt:second.receipt_id,put_receipt:put.receipt_id,delete_receipt:del.receipt_id,operation_scope:true,duplicate_replayed:true,conflict_denied:true,independent_readback:true,upstream:'original Foundry server handlers; disposable tenant; DELETE revokes publication, not customer data',founder_os:false}));
}finally{for(const c of [client,reader])if(c)await c.close().catch(()=>{});if(registered){await ok('/api/account','DELETE',{password});console.log('MANAGED_WRITE_FIXTURE_DELETED');}}
