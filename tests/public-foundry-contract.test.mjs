import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {foundryMcp} from '../src/mcp.mjs';

test('anonymous directory, authenticated Builder and standalone native contracts remain distinct',async()=>{
 const principal={id:'00000000-0000-4000-8000-000000000001',scopes:['builder:read','builder:write','managed:invoke','google-workspace:read'],plan:'free'};
 const app=express();
 app.all('/public',foundryMcp(null));
 app.all('/directory',foundryMcp(principal,{directoryPlugin:true}));
 app.all('/native',foundryMcp(principal));
 const server=app.listen(0,'127.0.0.1');
 await once(server,'listening');
 const clients=[];
 try{
  const lists={};
  for(const name of ['public','directory','native']){
   const c=new Client({name:'contract-regression',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
   clients.push(c);
   await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/'+name)));
   lists[name]=(await c.listTools()).tools;
  }
  const names=Object.fromEntries(Object.entries(lists).map(([k,v])=>[k,v.map(x=>x.name)]));
  const publicNames=names.public,directoryNames=names.directory,nativeNames=names.native;
  for(const n of ['open_foundry_app','agent_integration_evidence_check','assess_commerce_readiness','search_servers','get_server_tools','discover_provider_integrations','get_commercial_offers','recommend_commercial_offer','planning_prepare','planning_inspect_context','planning_research','planning_compare_options','planning_create','planning_critique','planning_revise','planning_compile','discover_stuck_signals','verify_residual_pain','recommend_commercial_action']){
   assert.ok(publicNames.includes(n),'anonymous public catalog missing '+n);
  }
  for(const n of ['get_authenticated_identity','list_my_servers','create_server','update_server','update_server_tool','validate_server','add_readonly_tool','import_openapi','publish_server','get_server_usage','inspect_owned_server','test_readonly_tool']){
   assert.ok(!publicNames.includes(n),'anonymous public catalog exposed Builder operation '+n);
   assert.ok(directoryNames.includes(n),'authenticated Builder catalog missing '+n);
  }
  assert.ok(!directoryNames.includes('get_commercial_offers'),'OAuth Directory contract must not expose public commerce-only tools');
  for(const n of ['get_commercial_offers','recommend_commercial_offer']){
   assert.ok(publicNames.includes(n),'anonymous public directory lost '+n);
   assert.ok(!directoryNames.includes(n),'OAuth Directory contract must not expose '+n);
   assert.ok(nativeNames.includes(n),'standalone native contract lost '+n);
  }
  for(const n of ['list_owned_read_tools','invoke_owned_read_tool']){
   assert.ok(!publicNames.includes(n),'anonymous catalog exposed '+n);
   assert.ok(nativeNames.includes(n),'standalone native contract lost '+n);
  }
  assert.ok(!directoryNames.includes('provider_gateway_read'));
  assert.ok(nativeNames.includes('provider_gateway_read'));
  for(const n of ['inspect_owned_server','test_readonly_tool','update_server','update_server_tool','validate_server'])assert.ok(nativeNames.includes(n),'native Builder catalog missing '+n);
  const updateServer=lists.directory.find(t=>t.name==='update_server');
  const updateTool=lists.directory.find(t=>t.name==='update_server_tool');
  const validate=lists.directory.find(t=>t.name==='validate_server');
  const upstreamTest=lists.directory.find(t=>t.name==='test_readonly_tool');
  assert.ok(updateServer.inputSchema.properties.name&&updateServer.inputSchema.properties.description);
  assert.ok(updateTool.inputSchema.properties.tool_id&&updateTool.inputSchema.properties.url&&updateTool.inputSchema.properties.params);
  assert.ok(validate.inputSchema.properties.server_id);
  assert.match(upstreamTest.description,/real external read request/i);
  assert.match(upstreamTest.description,/never writes upstream data/i);
  assert.equal(validate.annotations.readOnlyHint,true);
  assert.equal(upstreamTest.annotations.openWorldHint,true);
  const search=lists.public.find(t=>t.name==='search_servers');
  const getTools=lists.public.find(t=>t.name==='get_server_tools');
  assert.match(search.description,/published, public.*name or description/i);
  assert.match(search.description,/private and draft/i);
  assert.match(getTools.description,/catalog inspection only/i);
  assert.match(getTools.description,/does not invoke tools/i);
  const evidence=lists.public.find(t=>t.name==='agent_integration_evidence_check');
  const commerceReadiness=lists.public.find(t=>t.name==='assess_commerce_readiness');
  const signals=Object.fromEntries(['discover_stuck_signals','verify_residual_pain','recommend_commercial_action'].map(name=>[name,lists.public.find(t=>t.name===name)]));
  const offers=lists.public.find(t=>t.name==='get_commercial_offers');
  const offerMatch=lists.public.find(t=>t.name==='recommend_commercial_offer');
  assert.match(evidence.description,/caller-reported/i);
  assert.match(evidence.description,/independently verify/i);
  assert.match(evidence.description,/assess_commerce_readiness/i);
  assert.match(commerceReadiness.description,/static lexical triage/i);
  assert.match(commerceReadiness.description,/agent_integration_evidence_check/i);
  assert.match(signals.discover_stuck_signals.description,/verify_residual_pain/i);
  assert.match(signals.verify_residual_pain.description,/recommend_commercial_action/i);
  assert.match(signals.recommend_commercial_action.description,/recommend_commercial_offer/i);
  assert.match(offers.description,/complete published Foundry offer catalog/i);
  assert.match(offers.description,/collect payment/i);
  assert.match(offerMatch.description,/five-field API scope/i);
  assert.match(offerMatch.description,/recommend_commercial_action/i);
  assert.ok(lists.public.find(t=>t.name==='search_servers').inputSchema.properties.query.description);
  assert.ok(lists.public.find(t=>t.name==='get_server_tools').inputSchema.properties.slug.description);
  assert.ok(lists.public.find(t=>t.name==='recommend_commercial_offer').inputSchema.properties.public_https.description);
  const planning=lists.public.filter(t=>t.name.startsWith('planning_'));
  assert.equal(planning.length,8);
  assert.equal(new Set(planning.map(t=>t.description)).size,8,'planning tools need distinct use guidance');
  for(const t of planning)assert.match(t.description,/Does not|does not/i,t.name+' must state its boundary');
  for(const t of [...lists.public,...lists.directory,...lists.native])for(const k of ['readOnlyHint','destructiveHint','openWorldHint'])assert.equal(typeof t.annotations?.[k],'boolean',t.name+':'+k);
 }finally{for(const c of clients)await c.close().catch(()=>{});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
