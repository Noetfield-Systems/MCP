// Current-release acceptance of a real public HTTPS upstream through a private, owner-authorized MCP server.
// Uses a disposable Foundry account and removes it, its key, server and execution records after verification.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {assertProductionSourceSha, expectedProductionSourceSha} from './production-source-sha.mjs';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const expected=expectedProductionSourceSha();
const id=randomUUID(),email='conformance-market-'+id.slice(0,12)+'@foundry.invalid';
const password='Foundry-Market!'+randomUUID();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let cookie='',created=false,keyId=null,serverId=null,client=null,preserveReceipt=false;

async function request(path,{method='GET',data,bearer}={}){
 const response=await fetch(base+path,{method,headers:{
  ...(cookie&&!bearer?{cookie}:{}),
  ...(bearer?{Authorization:'Bearer '+bearer}:{}),
  ...(data!==undefined?{'Content-Type':'application/json'}:{})
 },body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 if(!cookie&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
 return response;
}
async function json(path,opts={}){
 const response=await request(path,opts),body=await response.json().catch(()=>({}));
 assert.ok(response.status>=200&&response.status<300,path+' HTTP '+response.status+' '+JSON.stringify(body).slice(0,200));
 return body;
}
try{
 let deployed=null;
 for(let attempt=0;attempt<18;attempt++){
  try{const r=await fetch(base+'/api/status',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(r.ok)deployed=(await r.json()).deployment.git_sha;}catch{}
  if(deployed&&deployed===expected)break;
  if(attempt===17)throw Error('EXACT_PRODUCTION_SOURCE_SHA_NOT_OBSERVED expected='+expected+' actual='+deployed);
  await wait(10000);
 }
 assert.ok(deployed);assertProductionSourceSha(deployed);

 const signup=await request('/api/auth/register',{method:'POST',data:{email,password}});
 assert.equal(signup.status,201,'disposable owner account registered');created=true;
 const made=await json('/api/servers/from-template',{method:'POST',data:{template_id:'world_bank_countries'}});
 const server=made.server;serverId=server.id;
 assert.equal(made.template_id,'world_bank_countries');
 const detail=await json('/api/servers/'+server.id);
 const tool=detail.tools.find(t=>t.name==='country_facts');assert.ok(tool,'owner can inspect the declared upstream tool');
 const published=await json('/api/servers/'+server.id+'/publish',{method:'POST',data:{visibility:'private'}});
 assert.equal(published.server.status,'published');
 assert.equal(published.server.visibility,'private');
 assert.ok(published.published_revision,'exact published revision returned');
 const own=await json('/api/servers');
 assert.ok(own.servers.some(s=>s.id===server.id&&s.slug===server.slug),'owner-scoped server discovery');
 const apiKey=await json('/api/keys',{method:'POST',data:{label:'Temporary current-release MCP acceptance',scopes:['managed:invoke'],expires_in_seconds:3600}});
 keyId=apiKey.key.id;assert.ok(apiKey.secret.startsWith('fdy_'));

 const denied=await request('/mcp/'+server.slug,{method:'POST',data:{jsonrpc:'2.0',id:1,method:'tools/list',params:{} }});
 assert.equal(denied.status,401,'private server rejects unauthenticated MCP discovery');
 assert.match(denied.headers.get('www-authenticate')||'',/Bearer/,'private server advertises bearer authentication');

 client=new Client({name:'foundry-current-release-world-bank-acceptance',version:'1.0.0'});
 await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp/'+server.slug),{requestInit:{headers:{Authorization:'Bearer '+apiKey.secret}}}));
 const listed=await client.listTools();
 assert.deepEqual(listed.tools.map(t=>t.name),['country_facts'],"named client discovers only this owner's published tool");
 const result=await client.callTool({name:'country_facts',arguments:{country:'CA'}});
 assert.notEqual(result.isError,true,'real upstream MCP tools/call succeeds');
 const upstreamText=result.content?.find(x=>x.type==='text')?.text||'';
 assert.ok(upstreamText.includes('Canada'),'actual World Bank API response returned through MCP');

 let invalidRejected=false;
 try{const invalid=await client.callTool({name:'country_facts',arguments:{}});invalidRejected=invalid.isError===true;}
 catch{invalidRejected=true;}
 assert.equal(invalidRejected,true,'missing required country input is rejected');

 const diagnostics=await json('/api/servers/'+server.id+'/diagnostics');
 assert.ok(diagnostics.summary.calls>=1&&diagnostics.summary.success>=1,'durable Foundry-side execution receipt');
 const receipt=diagnostics.recent.find(e=>e.tool_name==='country_facts'&&e.success===true);
 assert.ok(receipt?.id,'durable success receipt ID exists');
 assert.ok(diagnostics.tools.some(t=>t.tool_name==='country_facts'&&t.calls>=1&&t.success>=1),'per-tool execution metrics persisted');
 const lab=await json('/api/lab/servers/'+server.id+'/checks',{method:'POST',data:{checks:[{tool_id:tool.id,args:{country:'CA'}}]}});
 assert.equal(lab.all_passed,true,'Verification Lab records a passing owner-authorized GET');
 const labSnapshot=await json('/api/lab/servers/'+server.id);
 const labReceipt=lab.results?.[0];
 assert.ok(labReceipt?.id&&labSnapshot.checks.some(x=>x.id===labReceipt.id&&x.outcome==='passed'),'durable Verification Lab receipt persists');
 preserveReceipt=true;
 console.log(JSON.stringify({result:'PASS',classification:'CURRENT_RELEASE_REAL_PUBLIC_API_MCP_TEST_FIXTURE',production_sha:deployed,published_revision:published.published_revision,source_api:'World Bank Countries API',operation:'country_facts',named_client:'foundry-current-release-world-bank-acceptance',owner_scoped_discovery:true,unauthorized_rejected:true,upstream_tools_call:'PASS',upstream_response:'Canada',invalid_input_rejected:true,mcp_execution_receipt_id:receipt.id,verification_lab_receipt_id:labReceipt.id,external_customer:false,paid_order:false}));
}catch(error){
 console.error('MARKET_FIXTURE_ACCEPTANCE_FAILED',error?.stack||String(error));
 throw error;
}finally{
 if(client)await client.close().catch(()=>{});
 if(created){
  let apiKeyRevoked=!keyId,sessionRevoked=false;
  if(process.env.FOUNDRY_PRESERVE_RECEIPTS==='true'&&preserveReceipt&&keyId){
   try{const r=await request('/api/keys/'+keyId,{method:'DELETE'});const body=await r.json().catch(()=>({}));apiKeyRevoked=r.status===200&&body.revoked===true;}catch{}
   if(apiKeyRevoked){
    try{const r=await request('/api/auth/logout',{method:'POST',data:{}});const body=await r.json().catch(()=>({}));sessionRevoked=r.status===200&&body.ok===true;}catch{}
   }
  }
  if(process.env.FOUNDRY_PRESERVE_RECEIPTS==='true'&&preserveReceipt&&apiKeyRevoked&&sessionRevoked){
   console.log(JSON.stringify({classification:'PERSISTENT_INTERNAL_ACCEPTANCE_FIXTURE_NOT_CUSTOMER',server_id:serverId,private:true,api_key_revoked:true,session_revoked:true,receipt_retained:true}));
  }else{
   const deleted=await json('/api/account',{method:'DELETE',data:{password}});
   assert.equal(deleted.deleted,true,'fixture account, private server and execution receipts cleaned up');
   console.log('MARKET_FIXTURE_ACCOUNT_DELETED');
  }
 }
}
