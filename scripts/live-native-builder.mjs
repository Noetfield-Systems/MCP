import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {workflowClient} from '../public/examples/foundry-workflow-client.mjs';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
const nativeFetch=globalThis.fetch.bind(globalThis);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function safeFetch(input,init){
 const body=init?.body;
 const replayable=body===undefined||body===null||typeof body==='string'||body instanceof URLSearchParams||body instanceof Uint8Array||body instanceof ArrayBuffer||ArrayBuffer.isView(body);
 for(let attempt=0;attempt<3;attempt++){
  const response=await nativeFetch(input,init);
  if(response.status!==429)return response;
  const payload=await response.clone().json().catch(()=>null);
  const retryAfter=Number(response.headers.get('retry-after'));
  if(payload?.error!=='RATE_LIMIT'||!replayable||!Number.isInteger(retryAfter)||retryAfter<1||retryAfter>60||attempt===2)return response;
  console.log('FOUNDRY_GLOBAL_RATE_LIMIT_BACKOFF '+retryAfter+'s');
  await wait((retryAfter+1)*1000);
 }
 throw Error('UNREACHABLE_RATE_LIMIT_RETRY_STATE');
}
const suffix=randomUUID().slice(0,12).toLowerCase();
const email='conformance-'+suffix+'@foundry.invalid';
const password='Conformance!'+randomUUID();
const expectedDeploySha=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.GITHUB_SHA||null;
let cookie='',created=false;
const externalSourceReadback=async(endpoint,selectedTools=[])=>{
 const response=await safeFetch(base+'/api/external-mcp',{headers:{...(cookie?{cookie}:{}),'Cache-Control':'no-store'},signal:AbortSignal.timeout(10000)});
 if(!response.ok)return null;
 const data=await response.json().catch(()=>null);
 const existing=data?.sources?.find(x=>x.endpoint===endpoint);
 if(!existing)return null;
 const names=Array.isArray(existing.tools)?existing.tools.map(x=>x.name):[];
 if(selectedTools.length&&!selectedTools.every(name=>names.includes(name)))return null;
 return existing;
};
const post=async(path,body,method='POST')=>{
 for(let attempt=0;attempt<5;attempt++){
  const response=await safeFetch(base+path,{
   method,headers:{'content-type':'application/json',...(cookie?{cookie}:{} )},
   body:JSON.stringify(body),signal:AbortSignal.timeout(14000)
  });
  const raw=await response.text();let data;
  try{data=JSON.parse(raw);}catch{data={error:raw.slice(0,300)};}
  if(path==='/api/external-mcp'&&method==='POST'&&body?.selected_tools){
   // A Cloudflare Container can be stopped between deploy/acceptance and start
   // on first use. Reconcile the durable source row before retrying a 503 or
   // an idempotency conflict; never create a duplicate import.
   if((response.status===503&&data.error==='Foundry temporarily unavailable')||
      (response.status===400&&data.error==='EXTERNAL_SOURCE_ALREADY_EXISTS')){
    const existing=await externalSourceReadback(body.endpoint,body.selected_tools);
    if(existing)return {source:'external:'+existing.id,tools:existing.tools.map(x=>x.name),execution_verified:false};
   }
  }
  if(response.status===503&&path==='/api/external-mcp'&&data.error==='Foundry temporarily unavailable'&&attempt<4){
   const retryAfter=Number(response.headers.get('retry-after'));
   const delay=Number.isInteger(retryAfter)&&retryAfter>=1&&retryAfter<=30?retryAfter*1000:5000;
   console.log('FOUNDRY_CONTAINER_COLD_START_RETRY '+(attempt+1)+'/4 after '+delay+'ms');
   await wait(delay);
   continue;
  }
  if(!response.ok)throw Error(method+' '+path+' HTTP '+response.status+': '+(data.error||'unknown'));
  if(!cookie&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  return data;
 }
 throw Error('FOUNDRY_CONTAINER_COLD_START_RETRY_EXHAUSTED');
};
const result=r=>{
 assert.ok(!r.isError,JSON.stringify(r.content||r));
 return r.structuredContent||JSON.parse(r.content[0].text);
};
const makeClient=async(path,secret)=>{
 const client=new Client({name:'mcp-foundry-conformance',version:'0.1.0'});
 const transport=new StreamableHTTPClientTransport(new URL(base+path),{requestInit:{headers:{Authorization:'Bearer '+secret}}});
 await client.connect(transport);
 return client;
};
try{
 const releaseResponse=await safeFetch(base+'/api/status',{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(10000)});
 assert.equal(releaseResponse.status,200,'production release status available');
 const deployedRelease=(await releaseResponse.json()).deployment?.git_sha;
 if(expectedDeploySha)assert.equal(deployedRelease,expectedDeploySha,'production has not converged to the latest deployable source commit');
 const templatesResponse=await safeFetch(base+'/api/templates',{signal:AbortSignal.timeout(10000)});
 assert.equal(templatesResponse.status,200);
 const templateList=await templatesResponse.json();
 assert.ok(templateList.templates.some(t=>t.id==='github_profile'),'public starter catalog present');
 const invalidLead=await safeFetch(base+'/api/pilot-interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'test@foundry.invalid',contact_name:'Test',project_brief:'No contact consent supplied.'})});
 assert.equal(invalidLead.status,400,'unconsented lead rejected without storing');
 const register=await post('/api/auth/register',{email,password});assert.equal(register.account.email,email);created=true;
 const key=await post('/api/keys',{label:'E2E conformance disposable key'});
 assert.ok(key.secret.startsWith('fdy_'));
 const client=await makeClient('/mcp/foundry',key.secret);
 let privateClient;
 try{
   // Dedicated Judge.me transport, using the same disposable account and official SDK.
   // This is deployed Foundry boundary evidence, NOT live provider/merchant acceptance.
   const jmStatus=await safeFetch(base+'/api/integrations/judgeme/status',{headers:{cookie},signal:AbortSignal.timeout(10000)});
   assert.equal(jmStatus.status,200,'Judge.me status route available');
   const jm=await jmStatus.json();
   assert.equal(jm.connected,false,'disposable account must not inherit merchant credentials');
   assert.equal(jm.read_only,true);
   assert.equal(typeof jm.configured,'boolean');
   const unauthJM=await safeFetch(base+'/mcp/judgeme',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'}),signal:AbortSignal.timeout(10000)});
   assert.equal(unauthJM.status,401,'Judge.me transport requires authorization');
   const jmPage=await safeFetch(base+'/judgeme.html',{signal:AbortSignal.timeout(10000)});
   assert.equal(jmPage.status,200);
   assert.match(await jmPage.text(),/judgeme_get_product_rating_summary/);
   const jmSolutions=await safeFetch(base+'/solutions',{signal:AbortSignal.timeout(10000)});
   assert.equal(jmSolutions.status,200);
   assert.match(await jmSolutions.text(),/href="\/judgeme\.html"/);
   const jmClient=await makeClient('/mcp/judgeme',key.secret);
   try {
     const names=(await jmClient.listTools()).tools.map(t=>t.name).sort();
     assert.deepEqual(names,['judgeme_get_product_rating_summary','judgeme_list_published_review_evidence']);
     for(const name of names){
       const out=await jmClient.callTool({name,arguments:{product_handle:'qa-unconnected-product'}});
       assert.equal(out.isError,true);
       assert.equal(out.content[0].text,'JUDGEME_NOT_CONNECTED');
     }
     const deploy=await safeFetch(base+'/api/status',{signal:AbortSignal.timeout(10000)});
     assert.equal(deploy.status,200);
     const git=(await deploy.json()).deployment.git_sha;
     const expected=process.env.FOUNDRY_EXPECTED_DEPLOY_SHA||process.env.GITHUB_SHA;
      const exactCommit=!expected||git===expected;
     console.log(JSON.stringify({classification:exactCommit?'LIVE_FOUNDRY_BOUNDARY_NOT_PROVIDER_QA':'STALE_PROVIDER_BOUNDARY_EVIDENCE_NOT_ACCEPTED',result:exactCommit?'PASS':'STALE_NOT_ACCEPTED',endpoint:base+'/mcp/judgeme',commit:git,expected_commit:process.env.GITHUB_SHA||null,client:'official Node MCP SDK',configured:jm.configured,connected:false,tools:names,unauthorized_denied:true,unconnected_calls_denied:true,activation_link:true}));
   }finally{await jmClient.close();}
   // Scoped gateway acceptance: disposable account, no external provider grant.
   const gatewayKey=await post('/api/keys',{label:'Gateway acceptance',scopes:['judgeme:invoke'],expires_in_seconds:600});
   const gatewayClient=await makeClient('/mcp/foundry',gatewayKey.secret);
   try{
     const scopedNames=(await gatewayClient.listTools()).tools.map(t=>t.name);
     assert.ok(scopedNames.includes('provider_gateway_read'));
     assert.ok(!scopedNames.includes('get_mcp_doctor_report'),'provider-only key cannot read builder diagnostics');
     assert.ok(!scopedNames.includes('run_mcp_verification_checks'),'provider-only key cannot run builder verification');
     const discover=result(await gatewayClient.callTool({name:'provider_gateway_read',arguments:{provider:'judgeme',operation:'discover'}}));
     assert.equal(discover.provider_read_verified,false);assert.equal(discover.tools.length,2);
     const blocked=await gatewayClient.callTool({name:'provider_gateway_read',arguments:{provider:'google',service:'tasks',operation:'discover'}});
     assert.equal(blocked.isError,true);assert.equal(blocked.content[0].text,'MCP_INSUFFICIENT_SCOPE');
     const unconnected=await gatewayClient.callTool({name:'provider_gateway_read',arguments:{provider:'judgeme',operation:'read',tool:'judgeme_get_product_rating_summary',arguments_json:'{"product_handle":"qa-unconnected-product"}'}});
     assert.equal(unconnected.isError,true);assert.equal(unconnected.content[0].text,'JUDGEME_NOT_CONNECTED');
     assert.equal((await client.listTools()).tools.some(t=>t.name==='provider_gateway_read'),false);
     const anonymous=await safeFetch(base+'/api/provider-gateway/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'judgeme',operation:'discover'})});
     assert.equal(anonymous.status,401);
     const browserDiscovery=await post('/api/provider-gateway/read',{provider:'judgeme',operation:'discover'});assert.equal(browserDiscovery.provider_read_verified,false);
     console.log('PROVIDER_GATEWAY_SCOPED_DISCOVERY_AND_UNCONNECTED_DENIAL_PASS_NOT_PROVIDER_ACCEPTANCE');
   }finally{await gatewayClient.close();}
   const tools=await client.listTools();const names=tools.tools.map(t=>t.name);
   for(const n of ['search_servers','create_server','update_server','update_server_tool','validate_server','inspect_owned_server','list_my_servers','add_readonly_tool','import_openapi','test_readonly_tool','publish_server','get_server_usage','get_mcp_doctor_report','run_mcp_verification_checks','accept_mcp_contract_baseline']) assert.ok(names.includes(n),'missing '+n);
   assert.ok(names.includes('open_foundry_app'),'MCP Apps host tool discoverable');
   const appTool=tools.tools.find(t=>t.name==='open_foundry_app');
   assert.equal(appTool._meta?.ui?.resourceUri,'ui://mcp-foundry/studio.html');
   const appResult=await client.callTool({name:'open_foundry_app',arguments:{}});
   assert.ok(!appResult.isError,'host app launch tool');
   const resources=await client.listResources();
   assert.ok(resources.resources.some(r=>r.uri==='ui://mcp-foundry/studio.html'),'MCP Apps resource list');
   const view=await client.readResource({uri:'ui://mcp-foundry/studio.html'});
   const html=view.contents?.[0]?.text||'';
   assert.ok(html.includes('MCP FOUNDRY')&&html.includes('Public directory'),'self-contained embedded Foundry View');
   const starter=await post('/api/servers/from-template',{template_id:'hacker_news'});
   assert.equal(starter.tools_added,1);
   assert.equal(starter.server.status,'draft');
   const renamed=await post('/api/servers/'+starter.server.id,{name:'HN Reader '+suffix,description:'Live operator lifecycle smoke'},'PATCH');
   assert.ok(renamed.server.name.includes('HN Reader'));
   const starterResult=result(await client.callTool({name:'test_readonly_tool',arguments:{server_id:starter.server.id,tool_name:'top_story_ids',arguments_json:JSON.stringify(starter.sample_args)}}));
   assert.equal(starterResult.ok,true,'starter does a live source-backed GET');
   assert.ok(Array.isArray(JSON.parse(starterResult.response))&&JSON.parse(starterResult.response).length>0);
   const slug='smoke-'+suffix;
   const server=result(await client.callTool({name:'create_server',arguments:{name:'Disposable Conformance '+suffix,slug,description:'Temporary real MCP integration check'}})).server;
   assert.ok(server.id);
   const add=result(await client.callTool({name:'add_readonly_tool',arguments:{server_id:server.id,name:'max_hn_item',description:'Fetch current maximum public Hacker News item identifier',url:'https://hacker-news.firebaseio.com/v0/maxitem.json',params:[]}}));
   assert.equal(add.status,'draft');
   const updatedServer=result(await client.callTool({name:'update_server',arguments:{server_id:server.id,name:'Disposable Conformance Updated '+suffix,description:'Updated by authenticated Builder'}}));
   assert.ok(updatedServer.server.name.includes('Updated'));
   const updatedTool=result(await client.callTool({name:'update_server_tool',arguments:{server_id:server.id,tool_id:add.tool.id,description:'Read current maximum Hacker News item identifier (updated definition)'}}));
   assert.ok(updatedTool.tool.description.includes('updated definition'));
   const definition=result(await client.callTool({name:'validate_server',arguments:{server_id:server.id}}));
   assert.equal(definition.valid,true,'local server-definition validation');
   const inspected=result(await client.callTool({name:'inspect_owned_server',arguments:{server_id:server.id}}));
   assert.equal(inspected.configuration.get_operations,1);
   const test=result(await client.callTool({name:'test_readonly_tool',arguments:{server_id:server.id,tool_name:'max_hn_item',arguments_json:'{}'}}));
   assert.equal(test.ok,true);assert.ok(Number.isInteger(Number(test.response))&&Number(test.response)>0);
   const doctorBefore=result(await client.callTool({name:'get_mcp_doctor_report',arguments:{server_id:server.id}}));
   assert.equal(doctorBefore.server.id,server.id);
   const doctorTool=doctorBefore.tools.find(t=>t.name==='max_hn_item');assert.ok(doctorTool?.id,'Doctor returns owned tool identity');
   const verification=result(await client.callTool({name:'run_mcp_verification_checks',arguments:{server_id:server.id,client_label:'other',checks:[{tool_id:doctorTool.id,args:{}}]}}));
   assert.equal(verification.all_passed,true);
   assert.equal(verification.results[0].client_label,'other');
   assert.equal(verification.results[0].client_label_source,'caller_asserted');
   assert.equal(verification.results[0].contract_status,'baseline_not_accepted','verification does not silently accept a contract baseline');
   const acceptedBaseline=result(await client.callTool({name:'accept_mcp_contract_baseline',arguments:{server_id:server.id,tool_id:doctorTool.id,expected_schema_hash:verification.results[0].schema_hash}}));
   assert.equal(acceptedBaseline.accepted,true,'owner explicitly accepts the current contract baseline');
   const verificationAfter=result(await client.callTool({name:'run_mcp_verification_checks',arguments:{server_id:server.id,client_label:'other',checks:[{tool_id:doctorTool.id,args:{}}]}}));
   assert.equal(verificationAfter.results[0].contract_status,'matches_baseline','subsequent verification matches the explicitly accepted baseline');
   const doctorAfter=result(await client.callTool({name:'get_mcp_doctor_report',arguments:{server_id:server.id}}));
   assert.ok(doctorAfter.checks.some(c=>c.client_label==='other'&&c.client_label_source==='caller_asserted'&&c.outcome==='passed'),'MCP verification receipt persisted and read back');
   console.log(JSON.stringify({classification:'LIVE_MCP_DOCTOR_VERIFICATION_BRIDGE_PASS',endpoint:base+'/mcp/foundry',client:'official Node MCP SDK',client_label:'other',client_label_source:'caller_asserted',owner_scope:true,real_upstream_get:true,explicit_baseline_acceptance:true,receipt_persisted:true,external_named_host:false}));
   const published=result(await client.callTool({name:'publish_server',arguments:{server_id:server.id,visibility:'private'}}));
   assert.equal(published.status,'published');
   privateClient=await makeClient('/mcp/'+slug,key.secret);
   const pubTools=await privateClient.listTools();assert.ok(pubTools.tools.some(t=>t.name==='max_hn_item'));
   const value=await privateClient.callTool({name:'max_hn_item',arguments:{}});
   assert.equal(value.isError,undefined);assert.ok(Number.isInteger(Number(value.content[0].text))&&Number(value.content[0].text)>0);
   // Real authenticated remote transport through the new import adapter.
   // This is a controlled same-product endpoint, not a third-party provider or customer.
   const remoteInput={name:'Disposable authenticated remote',endpoint:base+'/mcp/'+slug,auth_kind:'bearer',api_key:key.secret};
   const remotePreview=await post('/api/external-mcp',remoteInput);
   assert.equal(remotePreview.discovered,true);assert.ok(remotePreview.tools.some(t=>t.name==='max_hn_item'),'actual remote schema discovered');
   const remote=await post('/api/external-mcp',{...remoteInput,selected_tools:['max_hn_item'],expected_contract:remotePreview.contract});
   const remoteId=remote.source.slice(9);
   try{
    const discover=await post('/api/workflows/discover',{source:remote.source});assert.deepEqual(discover.tools.map(t=>t.name),['max_hn_item']);
    const externalWorkflow=(await post('/api/workflows',{name:'Authenticated imported MCP test',nodes:[{id:'input',type:'input',label:'Input',value:{}},{id:'read',type:'mcp_read',label:'Remote call',source:remote.source,tool:'max_hn_item',args:{}},{id:'output',type:'output',label:'Output',value:{$ref:'read'}}]})).workflow;
    const runResponse=await safeFetch(base+'/api/workflows/'+externalWorkflow.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(110000)});
    assert.equal(runResponse.status,200);
    const events=(await runResponse.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
    assert.equal(events.find(e=>e.type==='done')?.status,'succeeded');
    const runId=events.find(e=>e.type==='run')?.id;assert.ok(runId);
    const stored=await safeFetch(base+'/api/workflows/runs/'+runId,{headers:{cookie},signal:AbortSignal.timeout(10000)});assert.equal(stored.status,200);
    const {run}=await stored.json();assert.equal(run.output.verified,true);assert.ok(Number.isInteger(Number(run.output.data.content[0].text))&&Number(run.output.data.content[0].text)>0);
    const readback=await privateClient.callTool({name:'max_hn_item',arguments:{}});assert.ok(Number.isInteger(Number(readback.content[0].text))&&Number(readback.content[0].text)>0);
    // The same workflow is callable by an independently hosted server-side app.
    // Preserve original webhook permissions: only opt-in triggers expose own run receipts.
    const hook=await post('/api/workflows/'+externalWorkflow.id+'/triggers',{kind:'webhook',receipt_access:true});
    const webhook=workflowClient({triggerId:hook.trigger.id,secret:hook.secret,request:(url,init)=>safeFetch(base+new URL(url).pathname,init)});
    const eventId=randomUUID();
    try{
     assert.equal(hook.trigger.receipt_access,true);
     const admitted=await webhook.invoke({test:'application-fixture'},eventId);
     const replay=await webhook.invoke({test:'application-fixture'},eventId);assert.equal(replay.id,admitted.id);assert.equal(replay.replayed,true);
     await assert.rejects(webhook.receipt(runId),e=>e.status===404);
     let appRun;for(let i=0;i<40;i++){appRun=await webhook.receipt(admitted.id);if(appRun.status!=='running')break;await new Promise(r=>setTimeout(r,1500))}
     assert.equal(appRun.status,'succeeded');assert.equal(appRun.output.verified,true);assert.ok(Number.isInteger(Number(appRun.output.data.content[0].text)));
     const denied=await safeFetch(base+hook.webhook_path+'/runs/'+admitted.id,{signal:AbortSignal.timeout(10000)});assert.equal(denied.status,404);
     await post('/api/workflows/'+externalWorkflow.id+'/triggers/'+hook.trigger.id,{},'DELETE');
     await assert.rejects(webhook.receipt(admitted.id),e=>e.status===404);
     console.log(JSON.stringify({classification:'REAL_SERVER_SIDE_APPLICATION_SDK_CONTROLLED_FIXTURE',workflow_id:externalWorkflow.id,run_id:admitted.id,authenticated_webhook:true,replayed:true,persisted_result:true,unrelated_run_denied:true,anonymous_denied:true,revocation:true,external_platform:false,external_customer:false}));
    }finally{await post('/api/workflows/'+externalWorkflow.id+'/triggers/'+hook.trigger.id,{},'DELETE').catch(()=>{})}
    console.log(JSON.stringify({classification:'REAL_AUTHENTICATED_IMPORTED_MCP_CONTROLLED_ENDPOINT',source:remote.source,run_id:runId,remote_schema:true,workflow_execution:true,independent_sdk_readback:true,external_provider:false,external_customer:false}));
   }finally{await post('/api/external-mcp/'+remoteId,{},'DELETE')}
   const usage=result(await client.callTool({name:'get_server_usage',arguments:{server_id:server.id}})).usage;
   assert.ok(usage.calls>=1&&usage.successes>=1,'real persisted invocation observed');
   const diagnostics=await safeFetch(base+'/api/servers/'+server.id+'/diagnostics',{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(diagnostics.status,200,'owner-scoped diagnostics available for genuine managed calls');
   const evidence=await diagnostics.json();
   assert.ok(evidence.summary.calls>=1&&evidence.summary.success>=1,'actual managed execution in diagnostics');
   assert.ok(evidence.summary.p95_ms>=0,'observed p95 from PostgreSQL');
   assert.ok(evidence.recent.some(t=>t.tool_name==='max_hn_item'&&t.success),'real tool call stored');
   assert.ok(evidence.redacted,'no raw arguments or credential logging');
   // New owner-scoped Test Lab: actual GET, durable receipt, authorization and
   // explicit baseline acceptance. Test traffic is never counted as customers.
   const unauthLab=await safeFetch(base+'/api/lab/servers/'+server.id,{signal:AbortSignal.timeout(9000)});
   assert.equal(unauthLab.status,401,'anonymous Lab evidence is forbidden');
   const preLab=await safeFetch(base+'/api/lab/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(preLab.status,200,'owner may read Lab evidence');
   const before=await preLab.json();
   assert.ok(before.tools.some(t=>t.name==='max_hn_item'),'owned tool selection is real');
   const ownerCheck=await post('/api/lab/servers/'+server.id+'/checks',{checks:[{tool_id:add.tool.id,args:{}}]});
   assert.equal(ownerCheck.results.length,1,'one bounded owner test receipt');
   assert.equal(ownerCheck.results[0].outcome,'passed','live public GET check completed');
   assert.equal(ownerCheck.results[0].contract_status,'matches_baseline','first successful check established the baseline');
   assert.ok(ownerCheck.results[0].schema_hash?.length===64);
   assert.ok(!JSON.stringify(ownerCheck).includes('hacker-news.firebaseio.com'),'no upstream URL in Lab receipt');
   const afterLab=await safeFetch(base+'/api/lab/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(afterLab.status,200);
   const savedLab=await afterLab.json();
   assert.ok(savedLab.checks.some(c=>c.id===ownerCheck.results[0].id),'receipt persisted in PostgreSQL');
   assert.equal(savedLab.doctor.independent_certification,false,'no false external certification');
   const baseline=await post('/api/lab/servers/'+server.id+'/baselines/'+add.tool.id+'/accept',{
     expected_schema_hash:ownerCheck.results[0].schema_hash
   });
   assert.equal(baseline.accepted,true,'owner explicitly accepted the current source shape');
   const ranked=await post('/api/lab/curate',{tools:before.tools});
   assert.ok(ranked.suggestions.some(t=>t.name==='max_hn_item'),'curation uses actual owned definitions');
   const privatePassport=await safeFetch(base+'/api/passport/'+slug,{signal:AbortSignal.timeout(9000)});
   assert.equal(privatePassport.status,404,'private integration never has public Passport');
   const other=await safeFetch(base+'/api/servers/'+server.id+'/diagnostics',{signal:AbortSignal.timeout(9000)});
   assert.equal(other.status,401,'no anonymous access to diagnostics');
   // A newly staged tool must not affect the live published MCP tool list.
   const staged=await post('/api/servers/'+server.id+'/tools',{
     name:'draft_probe',description:'Staged draft-only Hacker News read probe',
     url:'https://hacker-news.firebaseio.com/v0/maxitem.json',params:[]
   });
   assert.equal(staged.tool.name,'draft_probe');
   const dirtyResponse=await safeFetch(base+'/api/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(8000)});
   assert.equal(dirtyResponse.status,200);
   const dirty=await dirtyResponse.json();
   assert.equal(dirty.server.status,'published','staged tool does not unpublish');
   assert.equal(dirty.server.has_unpublished_changes,true);
   const liveList=await privateClient.listTools();
   assert.ok(liveList.tools.some(t=>t.name==='max_hn_item'));
   assert.ok(!liveList.tools.some(t=>t.name==='draft_probe'),'draft tool is not remotely visible');
   const continued=await privateClient.callTool({name:'max_hn_item',arguments:{}});
   assert.ok(!continued.isError,'old published tool remains callable during edit');
   const nextPublish=result(await client.callTool({name:'publish_server',arguments:{server_id:server.id,visibility:'private'}}));
   assert.ok(nextPublish.published_revision>published.published_revision,'new immutable revision cutover');
   const nextList=await privateClient.listTools();
   assert.ok(nextList.tools.some(t=>t.name==='draft_probe'),'new tool appears only after published cutover');
   const stopped=await post('/api/servers/'+server.id+'/unpublish',{});
   assert.equal(stopped.status,'draft');
   const disabled=await safeFetch(base+'/mcp/'+slug,{method:'GET',signal:AbortSignal.timeout(8000)});
   assert.equal(disabled.status,404,'unpublished managed endpoint not available');
   const republished=result(await client.callTool({name:'publish_server',arguments:{server_id:server.id,visibility:'private'}}));
   assert.equal(republished.status,'published');
   const removed=await post('/api/tools/'+add.tool.id,{},'DELETE');
   assert.equal(removed.deleted,true,'owned tool removed');
   const starterDeleted=await post('/api/servers/'+starter.server.id,{},'DELETE');
   assert.equal(starterDeleted.deleted,true,'owned starter server removed');
   const observed=await safeFetch(base+'/api/me/activation',{headers:{cookie},signal:AbortSignal.timeout(10000)});
   assert.equal(observed.status,200,'own activation history HTTP 200');
   const activation=await observed.json();
   assert.ok(activation.completed.template_started,'starter creation recorded');
   assert.ok(activation.completed.server_created,'native MCP server creation recorded');
   assert.ok(activation.completed.server_published,'native MCP publish recorded');
   assert.ok(activation.completed.tool_test_succeeded,'real upstream test recorded');
   assert.ok(activation.completed.api_key_created,'key creation recorded');
   assert.ok(activation.successful_managed_calls>=1,'managed tool invocation recorded');
   const anonymous=await safeFetch(base+'/api/servers',{signal:AbortSignal.timeout(8000)});
   assert.equal(anonymous.status,401,'private workspace needs authentication');
   const operatorDenied=await safeFetch(base+'/api/admin/pilot-interest',{signal:AbortSignal.timeout(8000)});
   assert.ok([403,503].includes(operatorDenied.status),'anonymous lead access denied');
   const adminFunnel=await safeFetch(base+'/api/admin/funnel',{signal:AbortSignal.timeout(8000)});
   assert.ok([403,503].includes(adminFunnel.status),'commercial funnel requires private operator authentication');
   console.log(JSON.stringify({result:'PASS',host:base,authentication:'bearer-key',created_server:true,starter_template:'PASS',edit_unpublish_delete:'PASS',operator_scope:'PASS',verified_activation:'PASS',lead_consent_validation:'PASS',read_only_tool_test:'PASS',private_mcp_connect:'PASS',real_tool_invocation:'PASS',stored_usage:'PASS',test_account:true,external_customer:false}));
 }finally{if(privateClient)await privateClient.close();await client.close();}
}finally{
 if(created){
  try{const deleted=await post('/api/account',{password},'DELETE');assert.equal(deleted.deleted,true);console.log('TEST_FIXTURE_ACCOUNT_DELETED');}
  catch(e){console.error('TEST_FIXTURE_CLEANUP_ERROR',String(e));process.exitCode=1;}
 }
}
