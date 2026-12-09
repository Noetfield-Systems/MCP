import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {foundryMcp} from '../src/mcp.mjs';

const account='00000000-0000-4000-8000-000000000001';
async function namesFor(principal,{directoryPlugin=false}={}){
 const app=express();app.all('/mcp',foundryMcp(principal,{directoryPlugin}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const client=new Client({name:'foundry-agent-gateway-contract',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
 try{
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/mcp')));
  return (await client.listTools()).tools.map(t=>t.name);
 }finally{await client.close().catch(()=>{});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}

test('workspace context tools require explicit builder:read and remain absent from the reviewed directory surface',async()=>{
 const reader={id:account,scopes:['builder:read'],plan:'free'};
 const legacy={id:account,scopes:null,plan:'free'};
 const readerNames=await namesFor(reader);
 for(const name of ['list_workspace_projects','search_workspace_knowledge','read_workspace_document','get_workspace_context'])assert.ok(readerNames.includes(name),name);
 const legacyNames=await namesFor(legacy);
 for(const name of ['list_workspace_projects','search_workspace_knowledge','read_workspace_document','get_workspace_context'])assert.ok(!legacyNames.includes(name),name+' must not inherit a legacy unscoped grant');
 const directoryNames=await namesFor({id:account,scopes:['builder:read','managed:invoke'],plan:'free'},{directoryPlugin:true});
 for(const name of ['list_workspace_projects','search_workspace_knowledge','read_workspace_document','get_workspace_context'])assert.ok(!directoryNames.includes(name),name+' must not silently expand the reviewed directory contract');
});

test('connected external MCP gateway tools require explicit managed:invoke',async()=>{
 const noInvoke=await namesFor({id:account,scopes:['builder:read'],plan:'free'});
 for(const name of ['list_connected_mcp_sources','list_connected_mcp_tools','invoke_connected_mcp_read_tool'])assert.ok(!noInvoke.includes(name),name);
 const invoke=await namesFor({id:account,scopes:['managed:invoke'],plan:'free'});
 for(const name of ['list_connected_mcp_sources','list_connected_mcp_tools','invoke_connected_mcp_read_tool'])assert.ok(invoke.includes(name),name);
 const legacy=await namesFor({id:account,scopes:null,plan:'free'});
 for(const name of ['list_connected_mcp_sources','list_connected_mcp_tools','invoke_connected_mcp_read_tool'])assert.ok(!legacy.includes(name),name+' must not inherit a legacy unscoped grant');
});
