import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {foundryMcp} from '../src/mcp.mjs';

test('public directory exposes fixed reviewed tools while independent native surface retains its contracts',async()=>{
 const principal={id:'00000000-0000-4000-8000-000000000001',scopes:['builder:read','builder:write','managed:invoke'],plan:'free'};
 const app=express();
 app.all('/directory',foundryMcp(principal,{directoryPlugin:true}));
 app.all('/native',foundryMcp(principal));
 const server=app.listen(0,'127.0.0.1');
 await once(server,'listening');
 const clients=[];
 try{
  const lists={};
  for(const name of ['directory','native']){
   const c=new Client({name:'contract-regression',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
   clients.push(c);
   await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/'+name)));
   lists[name]=(await c.listTools()).tools;
  }
  const pub=lists.directory.map(x=>x.name),native=lists.native.map(x=>x.name);
  for(const n of ['get_commercial_offers','recommend_commercial_offer','list_owned_read_tools','invoke_owned_read_tool','test_readonly_tool']){
   assert.ok(!pub.includes(n),'public contract contains '+n);
   assert.ok(native.includes(n),'native contract lost '+n);
  }
  for(const n of ['open_foundry_app','search_servers','get_server_tools','get_authenticated_identity','list_my_servers','create_server','add_readonly_tool','import_openapi','publish_server','get_server_usage','inspect_owned_server'])assert.ok(pub.includes(n),'public contract missing '+n);
  assert.ok(!pub.includes('provider_gateway_read'));
  assert.ok(!native.includes('inspect_owned_server'));
  for(const t of lists.directory)for(const k of ['readOnlyHint','destructiveHint','openWorldHint'])assert.equal(typeof t.annotations?.[k],'boolean',t.name+':'+k);
 }finally{for(const c of clients)await c.close().catch(()=>{});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
