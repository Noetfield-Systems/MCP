import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {workflowClient} from '../public/examples/foundry-workflow-client.mjs';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
const suffix=randomUUID().slice(0,12).toLowerCase();
const email='conformance-'+suffix+'@foundry.invalid';
const password='Conformance!'+randomUUID();
let cookie='',created=false;
const post=async(path,body,method='POST')=>{
 const response=await fetch(base+path,{
  method,headers:{'content-type':'application/json',...(cookie?{cookie}:{} )},
  body:JSON.stringify(body),signal:AbortSignal.timeout(14000)
 });
 const raw=await response.text();let data;
 try{data=JSON.parse(raw);}catch{data={error:raw.slice(0,300)};}
 if(!response.ok)throw Error(method+' '+path+' HTTP '+response.status+': '+(data.error||'unknown'));
 if(!cookie&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
 return data;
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
 const templatesResponse=await fetch(base+'/api/templates',{signal:AbortSignal.timeout(10000)});
 assert.equal(templatesResponse.status,200);
 const templateList=await templatesResponse.json();
 assert.ok(templateList.templates.some(t=>t.id==='github_profile'),'public starter catalog present');
 const invalidLead=await fetch(base+'/api/pilot-interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'test@foundry.invalid',contact_name:'Test',project_brief:'No contact consent supplied.'})});
 assert.equal(invalidLead.status,400,'unconsented lead rejected without storing');
 const register=await post('/api/auth/register',{email,password});assert.equal(register.account.email,email);created=true;
 const key=await post('/api/keys',{label:'E2E conformance disposable key'});
 assert.ok(key.secret.startsWith('fdy_'));
 const client=await makeClient('/mcp/foundry',key.secret);
 let privateClient;
 try{
   // Dedicated Judge.me transport, using the same disposable account and official SDK.
   // This is deployed Foundry boundary evidence, NOT live provider/merchant acceptance.
   const jmStatus=await fetch(base+'/api/integrations/judgeme/status',{headers:{cookie},signal:AbortSignal.timeout(10000)});
   assert.equal(jmStatus.status,200,'Judge.me status route available');
   const jm=await jmStatus.json();
   assert.equal(jm.connected,false,'disposable account must not inherit merchant credentials');
   assert.equal(jm.read_only,true);
   assert.equal(typeof jm.configured,'boolean');
   const unauthJM=await fetch(base+'/mcp/judgeme',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'}),signal:AbortSignal.timeout(10000)});
   assert.equal(unauthJM.status,401,'Judge.me transport requires authorization');
   const jmPage=await fetch(base+'/judgeme.html',{signal:AbortSignal.timeout(10000)});
   assert.equal(jmPage.status,200);
   assert.match(await jmPage.text(),/judgeme_get_product_rating_summary/);
   const jmSolutions=await fetch(base+'/solutions',{signal:AbortSignal.timeout(10000)});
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
     const deploy=await fetch(base+'/api/status',{signal:AbortSignal.timeout(10000)});
     assert.equal(deploy.status,200);
     const git=(await deploy.json()).deployment.git_sha;
     if(process.env.GITHUB_SHA)assert.equal(git,process.env.GITHUB_SHA,'Judge.me smoke must run on exact deployed commit');
     console.log(JSON.stringify({classification:'LIVE_FOUNDRY_BOUNDARY_NOT_PROVIDER_QA',result:'PASS',endpoint:base+'/mcp/judgeme',commit:git,client:'official Node MCP SDK',configured:jm.configured,connected:false,tools:names,unauthorized_denied:true,unconnected_calls_denied:true,activation_link:true}));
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
     const anonymous=await fetch(base+'/api/provider-gateway/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'judgeme',operation:'discover'})});
     assert.equal(anonymous.status,401);
     const browserDiscovery=await post('/api/provider-gateway/read',{provider:'judgeme',operation:'discover'});assert.equal(browserDiscovery.provider_read_verified,false);
     console.log('PROVIDER_GATEWAY_SCOPED_DISCOVERY_AND_UNCONNECTED_DENIAL_PASS_NOT_PROVIDER_ACCEPTANCE');
   }finally{await gatewayClient.close();}
   const tools=await client.listTools();const names=tools.tools.map(t=>t.name);
   for(const n of ['search_servers','create_server','list_my_servers','add_readonly_tool','import_openapi','test_readonly_tool','publish_server','get_server_usage','get_mcp_doctor_report','run_mcp_verification_checks']) assert.ok(names.includes(n),'missing '+n);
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
   const test=result(await client.callTool({name:'test_readonly_tool',arguments:{server_id:server.id,tool_name:'max_hn_item',arguments_json:'{}'}}));
   assert.equal(test.ok,true);assert.ok(Number.isInteger(Number(test.response))&&Number(test.response)>0);
   const doctorBefore=result(await client.callTool({name:'get_mcp_doctor_report',arguments:{server_id:server.id}}));
   assert.equal(doctorBefore.server.id,server.id);
   const doctorTool=doctorBefore.tools.find(t=>t.name==='max_hn_item');assert.ok(doctorTool?.id,'Doctor returns owned tool identity');
   const verification=result(await client.callTool({name:'run_mcp_verification_checks',arguments:{server_id:server.id,client_label:'other',checks:[{tool_id:doctorTool.id,args:{}}]}}));
   assert.equal(verification.all_passed,true);
   assert.equal(verification.results[0].client_label,'other');
   assert.equal(verification.results[0].client_label_source,'caller_asserted');
   const doctorAfter=result(await client.callTool({name:'get_mcp_doctor_report',arguments:{server_id:server.id}}));
   assert.ok(doctorAfter.checks.some(c=>c.client_label==='other'&&c.client_label_source==='caller_asserted'&&c.outcome==='passed'),'MCP verification receipt persisted and read back');
   console.log(JSON.stringify({classification:'LIVE_MCP_DOCTOR_VERIFICATION_BRIDGE_PASS',endpoint:base+'/mcp/foundry',client:'official Node MCP SDK',client_label:'other',client_label_source:'caller_asserted',owner_scope:true,real_upstream_get:true,receipt_persisted:true,external_named_host:false}));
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
    const runResponse=await fetch(base+'/api/workflows/'+externalWorkflow.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(110000)});
    assert.equal(runResponse.status,200);
    const events=(await runResponse.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
    assert.equal(events.find(e=>e.type==='done')?.status,'succeeded');
    const runId=events.find(e=>e.type==='run')?.id;assert.ok(runId);
    const stored=await fetch(base+'/api/workflows/runs/'+runId,{headers:{cookie},signal:AbortSignal.timeout(10000)});assert.equal(stored.status,200);
    const {run}=await stored.json();assert.equal(run.output.verified,true);assert.ok(Number.isInteger(Number(run.output.data.content[0].text))&&Number(run.output.data.content[0].text)>0);
    const readback=await privateClient.callTool({name:'max_hn_item',arguments:{}});assert.ok(Number.isInteger(Number(readback.content[0].text))&&Number(readback.content[0].text)>0);
    // The same workflow is callable by an independently hosted server-side app.
    // Preserve original webhook permissions: only opt-in triggers expose own run receipts.
    const hook=await post('/api/workflows/'+externalWorkflow.id+'/triggers',{kind:'webhook',receipt_access:true});
    const webhook=workflowClient({triggerId:hook.trigger.id,secret:hook.secret,request:(url,init)=>fetch(base+new URL(url).pathname,init)});
    const eventId=randomUUID();
    try{
     assert.equal(hook.trigger.receipt_access,true);
     const admitted=await webhook.invoke({test:'application-fixture'},eventId);
     const replay=await webhook.invoke({test:'application-fixture'},eventId);assert.equal(replay.id,admitted.id);assert.equal(replay.replayed,true);
     await assert.rejects(webhook.receipt(runId),e=>e.status===404);
     let appRun;for(let i=0;i<40;i++){appRun=await webhook.receipt(admitted.id);if(appRun.status!=='running')break;await new Promise(r=>setTimeout(r,1500))}
     assert.equal(appRun.status,'succeeded');assert.equal(appRun.output.verified,true);assert.ok(Number.isInteger(Number(appRun.output.data.content[0].text)));
     const denied=await fetch(base+hook.webhook_path+'/runs/'+admitted.id,{signal:AbortSignal.timeout(10000)});assert.equal(denied.status,404);
     await post('/api/workflows/'+externalWorkflow.id+'/triggers/'+hook.trigger.id,{},'DELETE');
     await assert.rejects(webhook.receipt(admitted.id),e=>e.status===404);
     console.log(JSON.stringify({classification:'REAL_SERVER_SIDE_APPLICATION_SDK_CONTROLLED_FIXTURE',workflow_id:externalWorkflow.id,run_id:admitted.id,authenticated_webhook:true,replayed:true,persisted_result:true,unrelated_run_denied:true,anonymous_denied:true,revocation:true,external_platform:false,external_customer:false}));
    }finally{await post('/api/workflows/'+externalWorkflow.id+'/triggers/'+hook.trigger.id,{},'DELETE').catch(()=>{})}
    console.log(JSON.stringify({classification:'REAL_AUTHENTICATED_IMPORTED_MCP_CONTROLLED_ENDPOINT',source:remote.source,run_id:runId,remote_schema:true,workflow_execution:true,independent_sdk_readback:true,external_provider:false,external_customer:false}));
   }finally{await post('/api/external-mcp/'+remoteId,{},'DELETE')}
   // Real third-party remote MCP provider: public Context7 documentation lookup.
   // One bounded read-only call, no customer credentials, no model inference or provider write.
   const context7Input={name:'Context7 public docs acceptance',endpoint:'https://mcp.context7.com/mcp',auth_kind:'none'};
   const context7Preview=await post('/api/external-mcp',context7Input);
   assert.equal(context7Preview.discovered,true,'Context7 Streamable HTTP discovery completed');
   assert.ok(context7Preview.contract,'Context7 contract fingerprint captured');
   assert.ok(context7Preview.tools.some(t=>t.name==='resolve-library-id'),'Context7 read-only resolver discovered');
   const context7=await post('/api/external-mcp',{...context7Input,selected_tools:['resolve-library-id'],expected_contract:context7Preview.contract});
   const context7Id=context7.source.slice(9);
   try{
    const context7Discovery=await post('/api/workflows/discover',{source:context7.source});
    assert.deepEqual(context7Discovery.tools.map(t=>t.name),['resolve-library-id']);
    const context7Workflow=(await post('/api/workflows',{name:'Context7 public provider acceptance',nodes:[
     {id:'input',type:'input',label:'Research query',value:{}},
     {id:'read',type:'mcp_read',label:'Resolve documentation library',source:context7.source,tool:'resolve-library-id',args:{libraryName:'Next.js',query:'App Router route handlers'}},
     {id:'output',type:'output',label:'Provider result',value:{$ref:'read'}}
    ]})).workflow;
    const context7Response=await fetch(base+'/api/workflows/'+context7Workflow.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(45000)});
    assert.equal(context7Response.status,200,'Context7 workflow admitted');
    const context7Events=(await context7Response.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
    assert.equal(context7Events.find(e=>e.type==='done')?.status,'succeeded','actual Context7 tool call succeeded');
    const context7RunId=context7Events.find(e=>e.type==='run')?.id;assert.ok(context7RunId);
    const context7Readback=await fetch(base+'/api/workflows/runs/'+context7RunId,{headers:{cookie},signal:AbortSignal.timeout(10000)});
    assert.equal(context7Readback.status,200,'Context7 workflow receipt persisted');
    const {run:context7Run}=await context7Readback.json();
    assert.equal(context7Run.output.verified,true,'provider reported a successful MCP result');
    const providerText=context7Run.output.data?.content?.map(x=>x.text||'').join('\n')||'';
    assert.ok(providerText.length>20,'nonempty result returned by the external provider');
    assert.match(providerText,/Next\.js|next\.js/i,'provider returned a result for the requested library');
    console.log(JSON.stringify({classification:'REAL_THIRD_PARTY_PUBLIC_MCP_PROVIDER_EXECUTION',provider:'Context7',endpoint:'https://mcp.context7.com/mcp',auth:'none',tool:'resolve-library-id',workflow_id:context7Workflow.id,run_id:context7RunId,provider_result_observed:true,persisted_receipt_readback:true,independent_outcome_verification:false,customer_data:false,customer_integration:false,model_inference:false}));
   }finally{await post('/api/external-mcp/'+context7Id,{},'DELETE')}
   const usage=result(await client.callTool({name:'get_server_usage',arguments:{server_id:server.id}})).usage;
   assert.ok(usage.calls>=1&&usage.successes>=1,'real persisted invocation observed');
   const diagnostics=await fetch(base+'/api/servers/'+server.id+'/diagnostics',{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(diagnostics.status,200,'owner-scoped diagnostics available for genuine managed calls');
   const evidence=await diagnostics.json();
   assert.ok(evidence.summary.calls>=1&&evidence.summary.success>=1,'actual managed execution in diagnostics');
   assert.ok(evidence.summary.p95_ms>=0,'observed p95 from PostgreSQL');
   assert.ok(evidence.recent.some(t=>t.tool_name==='max_hn_item'&&t.success),'real tool call stored');
   assert.ok(evidence.redacted,'no raw arguments or credential logging');
   // New owner-scoped Test Lab: actual GET, durable receipt, authorization and
   // explicit baseline acceptance. Test traffic is never counted as customers.
   const unauthLab=await fetch(base+'/api/lab/servers/'+server.id,{signal:AbortSignal.timeout(9000)});
   assert.equal(unauthLab.status,401,'anonymous Lab evidence is forbidden');
   const preLab=await fetch(base+'/api/lab/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(preLab.status,200,'owner may read Lab evidence');
   const before=await preLab.json();
   assert.ok(before.tools.some(t=>t.name==='max_hn_item'),'owned tool selection is real');
   const ownerCheck=await post('/api/lab/servers/'+server.id+'/checks',{checks:[{tool_id:add.tool.id,args:{}}]});
   assert.equal(ownerCheck.results.length,1,'one bounded owner test receipt');
   assert.equal(ownerCheck.results[0].outcome,'passed','live public GET check completed');
   assert.equal(ownerCheck.results[0].contract_status,'matches_baseline','first successful check established the baseline');
   assert.ok(ownerCheck.results[0].current_schema_hash?.length===64);
   assert.ok(!JSON.stringify(ownerCheck).includes('hacker-news.firebaseio.com'),'no upstream URL in Lab receipt');
   const afterLab=await fetch(base+'/api/lab/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(9000)});
   assert.equal(afterLab.status,200);
   const savedLab=await afterLab.json();
   assert.ok(savedLab.checks.some(c=>c.id===ownerCheck.results[0].id),'receipt persisted in PostgreSQL');
   assert.equal(savedLab.doctor.independent_certification,false,'no false external certification');
   const baseline=await post('/api/lab/servers/'+server.id+'/baselines/'+add.tool.id+'/accept',{
     expected_schema_hash:ownerCheck.results[0].current_schema_hash
   });
   assert.equal(baseline.accepted,true,'owner explicitly accepted the current source shape');
   const ranked=await post('/api/lab/curate',{tools:before.tools});
   assert.ok(ranked.suggestions.some(t=>t.name==='max_hn_item'),'curation uses actual owned definitions');
   const privatePassport=await fetch(base+'/api/passport/'+slug,{signal:AbortSignal.timeout(9000)});
   assert.equal(privatePassport.status,404,'private integration never has public Passport');
   const other=await fetch(base+'/api/servers/'+server.id+'/diagnostics',{signal:AbortSignal.timeout(9000)});
   assert.equal(other.status,401,'no anonymous access to diagnostics');
   // A newly staged tool must not affect the live published MCP tool list.
   const staged=await post('/api/servers/'+server.id+'/tools',{
     name:'draft_probe',description:'Staged draft-only Hacker News read probe',
     url:'https://hacker-news.firebaseio.com/v0/maxitem.json',params:[]
   });
   assert.equal(staged.tool.name,'draft_probe');
   const dirtyResponse=await fetch(base+'/api/servers/'+server.id,{headers:{cookie},signal:AbortSignal.timeout(8000)});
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
   const disabled=await fetch(base+'/mcp/'+slug,{method:'GET',signal:AbortSignal.timeout(8000)});
   assert.equal(disabled.status,404,'unpublished managed endpoint not available');
   const republished=result(await client.callTool({name:'publish_server',arguments:{server_id:server.id,visibility:'private'}}));
   assert.equal(republished.status,'published');
   const removed=await post('/api/tools/'+add.tool.id,{},'DELETE');
   assert.equal(removed.deleted,true,'owned tool removed');
   const starterDeleted=await post('/api/servers/'+starter.server.id,{},'DELETE');
   assert.equal(starterDeleted.deleted,true,'owned starter server removed');
   const observed=await fetch(base+'/api/me/activation',{headers:{cookie},signal:AbortSignal.timeout(10000)});
   assert.equal(observed.status,200,'own activation history HTTP 200');
   const activation=await observed.json();
   assert.ok(activation.completed.template_started,'starter creation recorded');
   assert.ok(activation.completed.server_created,'native MCP server creation recorded');
   assert.ok(activation.completed.server_published,'native MCP publish recorded');
   assert.ok(activation.completed.tool_test_succeeded,'real upstream test recorded');
   assert.ok(activation.completed.api_key_created,'key creation recorded');
   assert.ok(activation.successful_managed_calls>=1,'managed tool invocation recorded');
   const anonymous=await fetch(base+'/api/servers',{signal:AbortSignal.timeout(8000)});
   assert.equal(anonymous.status,401,'private workspace needs authentication');
   const operatorDenied=await fetch(base+'/api/admin/pilot-interest',{signal:AbortSignal.timeout(8000)});
   assert.ok([403,503].includes(operatorDenied.status),'anonymous lead access denied');
   const adminFunnel=await fetch(base+'/api/admin/funnel',{signal:AbortSignal.timeout(8000)});
   assert.ok([403,503].includes(adminFunnel.status),'commercial funnel requires private operator authentication');
   console.log(JSON.stringify({result:'PASS',host:base,authentication:'bearer-key',created_server:true,starter_template:'PASS',edit_unpublish_delete:'PASS',operator_scope:'PASS',verified_activation:'PASS',lead_consent_validation:'PASS',read_only_tool_test:'PASS',private_mcp_connect:'PASS',real_tool_invocation:'PASS',stored_usage:'PASS',test_account:true,external_customer:false}));
 }finally{if(privateClient)await privateClient.close();await client.close();}
}finally{
 if(created){
  try{const deleted=await post('/api/account',{password},'DELETE');assert.equal(deleted.deleted,true);console.log('TEST_FIXTURE_ACCOUNT_DELETED');}
  catch(e){console.error('TEST_FIXTURE_CLEANUP_ERROR',String(e));process.exitCode=1;}
 }
}
