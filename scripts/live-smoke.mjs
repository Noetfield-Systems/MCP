import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
const run=async()=>{
  const health=await fetch(base+'/healthz',{signal:AbortSignal.timeout(12000)});
  assert.equal(health.status,200,'health endpoint HTTP 200');
  const h=await health.json();assert.equal(h.ok,true,'PostgreSQL reachable');
  const page=await fetch(base+'/',{signal:AbortSignal.timeout(12000)});
  assert.equal(page.status,200,'website HTTP 200');
  const body=await page.text();assert.ok(body.includes('MCP FOUNDRY')||body.includes('MCP Foundry'),'actual web interface served');
  const docs=await fetch(base+'/developers',{signal:AbortSignal.timeout(12000)});
  assert.equal(docs.status,200,'customer-facing developer guide HTTP 200');
  const docsHTML=await docs.text();
  assert.ok(docsHTML.includes('Official Registry')&&docsHTML.includes('Streamable HTTP'),'published install and SDK guide');
  for(const route of ['/solutions','/web3','/collaborate']){
    const response=await fetch(base+route,{signal:AbortSignal.timeout(12000)});
    assert.equal(response.status,200,route+' independent commercial landing page live');
    const text=await response.text();
    assert.match(text,/<main id="main"/,'real accessible main content for '+route);
    assert.match(text,/MCP.*Foundry/i,'standalone Foundry brand on '+route);
  }
  const starters=await fetch(base+'/api/templates',{signal:AbortSignal.timeout(12000)});
  assert.equal(starters.status,200);
  const examples=(await starters.json()).templates;
  assert.ok(examples.some(t=>t.id==='dexscreener_market'&&t.tool_count===2),'real read-only Web3 source template');
  assert.ok(examples.some(t=>t.id==='world_bank_countries'),'official public business data starter');
  const roles=await fetch(base+'/api/opportunities/tracks',{signal:AbortSignal.timeout(12000)});
  assert.equal(roles.status,200);
  assert.equal((await roles.json()).tracks.length,6,'six independently classifiable business/developer pathways');
  const denied=await fetch(base+'/api/admin/opportunities',{signal:AbortSignal.timeout(12000)});
  assert.equal(denied.status,403,'partner applications remain private and operator-scoped');
  const invalid=await fetch(base+'/api/opportunities',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({track:'web3_builder',contact_consent:false,project_brief:'not consented'}),
    signal:AbortSignal.timeout(12000)});
  assert.equal(invalid.status,400,'no nonconsented partner lead accepted');
  const providerPortal=await fetch(base+'/providers',{signal:AbortSignal.timeout(12000)});
  assert.equal(providerPortal.status,200,'real publisher partner portal live');
  const providerHtml=await providerPortal.text();
  assert.match(providerHtml,/publisher-controlled program/i,'honest provider acquisition proposition');
  const privateInvestor=await fetch(base+'/api/admin/investor-evidence',{signal:AbortSignal.timeout(12000)});
  assert.ok([403,503].includes(privateInvestor.status),'investor evidence never public without operator token');
  const robots=await fetch(base+'/robots.txt',{signal:AbortSignal.timeout(12000)});
  assert.equal(robots.status,200,'robots indexing metadata HTTP 200');
  const cat=await fetch(base+'/api/catalog',{signal:AbortSignal.timeout(12000)});
  assert.equal(cat.status,200,'directory API HTTP 200');
  assert.ok(Array.isArray((await cat.json()).servers),'directory returns real server list');
  const manifestResponse=await fetch(base+'/server.json',{signal:AbortSignal.timeout(12000)});
  assert.equal(manifestResponse.status,200,'official manifest HTTP 200');
  const expected=JSON.parse(readFileSync(new URL('../server.json',import.meta.url),'utf8'));
  assert.deepEqual(await manifestResponse.json(),expected,'live manifest byte-equivalent JSON to repository canonical metadata');
  assert.equal(expected.remotes[0].url,'https://mcp.noetfield.com/mcp/foundry','registry URL is the branded public endpoint');
  const client=new Client({name:'foundry-live-smoke',version:'0.1.0'},{versionNegotiation:{mode:'auto'}});
  const transport=new StreamableHTTPClientTransport(new URL(expected.remotes[0].url));
  try{
    await client.connect(transport);
    const listed=await client.listTools();
    assert.ok(listed.tools.some(t=>t.name==='search_servers'),'official SDK discovers Foundry server tools');
    for(const name of ['planning_prepare','planning_inspect_context','planning_research','planning_compare_options','planning_create','planning_critique','planning_revise','planning_compile'])assert.ok(listed.tools.some(t=>t.name===name),'live planning tool '+name);
    for(const name of ['discover_stuck_signals','verify_residual_pain','recommend_commercial_action'])assert.ok(listed.tools.some(t=>t.name===name),'live stuck-signal tool '+name);
    const discovery=await client.callTool({name:'discover_stuck_signals',arguments:{}});
    assert.ok(!discovery.isError,'live evidence readback');
    assert.equal(discovery.structuredContent.schema,'noetfield.stuck-signal-public.v1');
    assert.equal(discovery.structuredContent.signals.length,4);
    const observedSignal=discovery.structuredContent.signals.find(s=>s.evidence?.[0]?.state==='RECENT_STORED_OBSERVATION');
    assert.ok(observedSignal,'at least one recent real stored first-party source observation');
    for(const name of ['verify_residual_pain','recommend_commercial_action']){
      const result=await client.callTool({name,arguments:{id:observedSignal.id}});
      assert.ok(!result.isError,'actual live '+name);
      assert.equal(result.structuredContent.signals[0].id,observedSignal.id);
      assert.equal(result.structuredContent.signals[0].buyer_intent,'UNCONFIRMED');
      assert.equal(result.structuredContent.signals[0].verified_residual_pain,false);
    }
    console.log(JSON.stringify({classification:'LIVE_PUBLIC_STUCK_SIGNAL_TEST_NOT_CUSTOMER',signal_id:observedSignal.id,source:observedSignal.evidence[0].source_url,observed_at:observedSignal.evidence[0].observed_at,tools_invoked:3}));
    const planning=await client.callTool({name:'planning_prepare',arguments:{input_json:JSON.stringify({objective:'Evaluate a public sample',audience:'FOUNDER',mode:'DEEP'})}});
    assert.ok(!planning.isError,'live planning preparation');
    assert.equal(planning.structuredContent.status,'CONTEXT_GAPS');
    const invalidPlan=await client.callTool({name:'planning_critique',arguments:{input_json:JSON.stringify({audience:'EVERYONE',targets:[],tasks:[]})}});
    assert.equal(invalidPlan.structuredContent.ok,false);
    assert.ok(invalidPlan.structuredContent.issues.some(x=>x.code==='PLAN_ENVELOPE'));
    const sample=JSON.parse(readFileSync(new URL('../tests/fixtures/planning-public.json',import.meta.url),'utf8'));
    sample.tasks[1].priority='P0';
    const compiled=await client.callTool({name:'planning_compile',arguments:{input_json:JSON.stringify(sample)}});
    assert.equal(compiled.structuredContent.status,'PARTIAL_PROPOSED_ACTIONS');
    assert.deepEqual(compiled.structuredContent.actions.map(a=>a.task_id),['evidence']);
    assert.equal(compiled.structuredContent.version,'0.2.0');
    const response=await client.callTool({name:'search_servers',arguments:{query:'nonexistent-smoke-search'}});
    assert.ok(Array.isArray(response.content),'actual MCP response content');
    assert.ok(!response.isError,'MCP directory tool succeeds');
    assert.ok(listed.tools.some(t=>t.name==='agent_integration_evidence_check'),'specialist discovered on live MCP');
    assert.ok(listed.tools.some(t=>t.name==='assess_commerce_readiness'),'commerce readiness discovered');
    const assessment=await client.callTool({name:'assess_commerce_readiness',arguments:{app_type:'public',files:[{name:'fixture.ts',text:'const params = { expiring: false };'}]}});
    assert.notEqual(assessment.isError,true);assert.equal(assessment.structuredContent.assessment,'static_triage_not_runtime_verification');assert.ok(assessment.structuredContent.findings.some(x=>x.code==='NON_EXPIRING_SETTING'));
    const observed=[{id:'happy_path',passed:true,evidence_ref:'smoke:01'},{id:'tool_schema_discovery',passed:true}];
    const direct=await fetch('https://platform.noetfield.com/api/agent-integration-evidence-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({observed}),signal:AbortSignal.timeout(12000)});
    assert.equal(direct.status,200,'native Platform API live');
    const directReceipt=await direct.json();
    const check=await client.callTool({name:'agent_integration_evidence_check',arguments:{observed}});
    assert.ok(!check.isError,'actual live specialist invocation succeeded');
    const receipt=check.structuredContent||JSON.parse(check.content[0].text);
    assert.equal(receipt.operation,'reference_feature_coverage');
    assert.equal(receipt.source_commit,'aefca75022aa044e9ca169f84cac3a08b3c556e6');
    assert.equal(receipt.independent_verification,false);
    assert.equal(receipt.result.coverage,1/7);
    assert.equal(receipt.input_sha256,directReceipt.input_sha256);
    assert.deepEqual(receipt.result,directReceipt.result);
    assert.equal(receipt.offer_id,'agent-ready-api');
    console.log(JSON.stringify({classification:'AUTOMATED_LIVE_SPECIALIST_TEST_NOT_CUSTOMER',receipt}));
    console.log(JSON.stringify({result:'PASS',endpoint:base+'/mcp/foundry',protocol:client.getProtocolEra?.(),tools:listed.tools.map(t=>t.name),health:'PASS',directory:'PASS'}));
  }finally{await client.close();}
};
let last;
for(let attempt=1;attempt<=8;attempt++){
  try{await run();process.exit(0);}catch(e){last=e;console.error('attempt',attempt,String(e?.message||e));if(attempt<8)await new Promise(resolve=>setTimeout(resolve,12000));}
}
console.error('FAIL',String(last?.message||last));process.exit(1);
