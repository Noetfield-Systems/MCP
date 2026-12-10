import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {foundryMcp} from '../src/mcp.mjs';

const outputDir=process.argv[2]||'tdqs-artifacts';
const fixturePrincipal={
  id:'00000000-0000-4000-8000-000000000001',
  key_id:'tdqs-catalog-fixture',
  scopes:['builder:read','builder:write'],
  expires_at:null,
  legacy_unscoped:false
};
const profiles=[
  {name:'public',serverName:'MCP Foundry — Public Directory',handler:foundryMcp(null)},
  {name:'native-builder',serverName:'MCP Foundry — Authenticated Builder (Native)',handler:foundryMcp(fixturePrincipal)},
  {name:'oauth-builder',serverName:'MCP Foundry — Authenticated Builder (OAuth)',handler:foundryMcp(fixturePrincipal,{directoryPlugin:true})}
];
const requiredPublic=[
  'open_foundry_app','agent_integration_evidence_check','planning_prepare',
  'planning_inspect_context','planning_research','planning_compare_options',
  'planning_create','planning_critique','planning_revise','planning_compile',
  'discover_stuck_signals','verify_residual_pain','recommend_commercial_action',
  'assess_commerce_readiness','search_servers','get_server_tools',
  'discover_provider_integrations','get_commercial_offers','recommend_commercial_offer'
];
const builderRequired=[
  'get_authenticated_identity','list_my_servers','create_server','update_server',
  'update_server_tool','validate_server','inspect_owned_server','add_readonly_tool',
  'import_openapi','test_readonly_tool','publish_server','get_server_usage',
  'get_mcp_doctor_report','run_mcp_verification_checks','accept_mcp_contract_baseline'
];
const forbiddenPublic=[
  'get_authenticated_identity','list_my_servers','create_server','update_server',
  'update_server_tool','validate_server','inspect_owned_server','add_readonly_tool',
  'import_openapi','test_readonly_tool','publish_server','get_server_usage',
  'run_mcp_verification_checks','accept_mcp_contract_baseline'
];

await mkdir(outputDir,{recursive:true});
for(const profile of profiles){
  const httpServer=createServer(profile.handler);
  httpServer.listen(0,'127.0.0.1');
  await once(httpServer,'listening');
  const address=httpServer.address();
  assert.ok(address&&typeof address==='object'&&address.port>0);
  const client=new Client({name:'foundry-tdqs-catalog-export',version:'1.0.0'});
  try{
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp/foundry`)));
    const listed=await client.listTools();
    assert.ok(Array.isArray(listed.tools),profile.name+' did not return tools/list');
    const names=listed.tools.map(tool=>tool.name);
    assert.equal(new Set(names).size,names.length,profile.name+' has duplicate tool names');
    if(profile.name===profiles[0].name){
      assert.deepEqual([...names].sort(),[...requiredPublic].sort(),'anonymous public catalog drifted unexpectedly');
      for(const name of forbiddenPublic)assert.ok(!names.includes(name),'anonymous catalog exposed owner-only tool '+name);
    }else{
      for(const name of builderRequired)assert.ok(names.includes(name),profile.name+' missing '+name);
    }
    const payload={serverName:profile.serverName,tools:listed.tools};
    await writeFile(`${outputDir}/${profile.name}.json`,JSON.stringify(payload,null,2)+'\n',{mode:0o600});
    process.stdout.write(JSON.stringify({profile:profile.name,tool_count:names.length,tools:names,side_effects:'tools/list only'})+'\n');
  }finally{
    try{await client.close();}catch{}
    const closed=once(httpServer,'close');
    httpServer.close();
    await closed;
  }
}
