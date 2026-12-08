// Uses a disposable Foundry account, never a customer account or revenue event.
// The public Hub case runs without provider secrets. Optional authenticated cases
// use explicitly scoped runtime credentials; no secrets or provider data are printed.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const email='provider-conformance-'+randomUUID().slice(0,12)+'@foundry.invalid',password='Provider-Conformance!'+randomUUID();
let cookie='',created=false;
async function call(path,method='GET',data,expected=200){
 const response=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(20000)});
 if(!cookie&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
 const value=await response.json().catch(()=>({}));
 assert.equal(response.status,expected,path+' status '+response.status+' '+String(value.error||'').slice(0,100));
 return value;
}
const cases=[
 {provider_id:'hugging_face',tool:'search_models',args:{search:'Qwen'}},
 {provider_id:'cloudflare',api_key:process.env.TEST_CF_READ_TOKEN,tool:'list_zones',args:{}},
 {provider_id:'resend',api_key:process.env.TEST_RESEND_READ_KEY,tool:'list_domains',args:{}},
 {provider_id:'meta_ads',api_key:process.env.TEST_META_ADS_READ_TOKEN,tool:'list_ad_accounts',args:{}},
 {provider_id:'n8n',api_key:process.env.TEST_N8N_READ_KEY,origin:process.env.TEST_N8N_ORIGIN,tool:'list_workflows',args:{}}
];
const receipts=[];
try{
 const catalog=await call('/api/provider-templates');
 assert.equal(catalog.providers.length,5);
 assert.ok(catalog.providers.every(p=>p.live_verified===false));
 await call('/api/auth/register','POST',{email,password},201);created=true;
 const key=await call('/api/keys','POST',{label:'Disposable provider acceptance key',scopes:['managed:invoke'],expires_in_seconds:3600},201);
 assert.ok(key.secret.startsWith('fdy_'));
 for(const x of cases){
  if(x.provider_id!=='hugging_face'&&(!x.api_key||(x.provider_id==='n8n'&&!x.origin))){receipts.push({provider:x.provider_id,state:'NOT_RUN_NO_TEST_GRANT'});continue}
  const body={provider_id:x.provider_id,...(x.api_key?{api_key:x.api_key}:{}),...(x.origin?{origin:x.origin}:{})};
  const made=await call('/api/servers/from-provider-template','POST',body,201);
  const s=made.server;
  assert.equal(made.credential_bound,!!x.api_key);
  assert.equal(made.upstream_verified,false);
  const detail=await call('/api/servers/'+s.id);
  const tool=detail.tools.find(t=>t.name===x.tool);assert.ok(tool);
  const upstream=await call('/api/tools/'+tool.id+'/test','POST',{args:x.args});
  assert.equal(upstream.ok,true);assert.ok(upstream.response.length>1);
  if(x.api_key){
   assert.equal(JSON.stringify(upstream).includes(x.api_key),false);
   await call('/api/servers/'+s.id+'/publish','POST',{visibility:'public'},409);
  }
  await call('/api/servers/'+s.id+'/publish','POST',{visibility:'private'});
  const client=new Client({name:'foundry-provider-acceptance',version:'1.0.0'});
  try{
   await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp/'+s.slug),{requestInit:{headers:{Authorization:'Bearer '+key.secret}}}));
   assert.ok((await client.listTools()).tools.some(t=>t.name===x.tool));
   const result=await client.callTool({name:x.tool,arguments:x.args});
   assert.equal(result.isError===true,false);assert.ok(result.content?.length);
   if(x.api_key)assert.equal(JSON.stringify(result).includes(x.api_key),false);
  }finally{await client.close()}
  const sources=await call('/api/servers/read-sources');
  const source='owned:'+s.id;
  assert.ok(sources.sources.some(v=>v.source===source));
  const discovered=await call('/api/workflows/discover','POST',{source});
  assert.ok(discovered.tools.some(t=>t.name===x.tool));
  if(x.provider_id==='hugging_face'){
   const {workflow}=await call('/api/workflows','POST',{name:'Owned provider live read',nodes:[{id:'input',type:'input',label:'Input',value:x.args},{id:'read',type:'mcp_read',label:'Provider',source,tool:x.tool,args:{$ref:'input'}},{id:'output',type:'output',label:'Output',value:{$ref:'read'}}]},201);
   const response=await fetch(base+'/api/workflows/'+workflow.id+'/runs',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(110000)});
   assert.equal(response.status,200);
   const events=(await response.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
   const runId=events.find(e=>e.type==='run')?.id;assert.ok(runId);
   assert.equal(events.find(e=>e.type==='done')?.status,'succeeded');
   const {run}=await call('/api/workflows/runs/'+runId);
   assert.equal(run.output.verified,true);
   assert.equal(run.output.source,'https://mcp.noetfield.com/mcp/'+s.slug);
   console.log(JSON.stringify({classification:'OWNED_PROVIDER_WORKFLOW_TEST_FIXTURE',provider:x.provider_id,run_id:runId,verified:true,external_customer:false}));
  }
  const usage=await call('/api/servers/'+s.id+'/diagnostics');
  assert.ok(usage.summary.success>=(x.provider_id==='hugging_face'?2:1));
  receipts.push({provider:x.provider_id,state:'PASS',upstream:'PASS',managed_mcp:'PASS',usage:'PASS'});
  await call('/api/servers/'+s.id,'DELETE');
 }
 console.log(JSON.stringify({receipts,test_fixture:true,external_customer:false,paid_order:false}));
}finally{
 if(created){const deleted=await call('/api/account','DELETE',{password});assert.equal(deleted.deleted,true)}
}
