import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const suffix=randomUUID().slice(0,12);
const email='directory-fixture-'+suffix+'@foundry.invalid';
const password='Directory-Fixture!'+randomUUID();
const label='Hacker News Headlines fixture '+suffix;
let cookie='',registered=false,serverId=null,serverSlug=null;

async function api(path,{method='GET',body}={}){
 const response=await fetch(base+path,{
  method,
  headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
  ...(body!==undefined?{body:JSON.stringify(body)}:{}),
  signal:AbortSignal.timeout(20000)
 });
 const raw=await response.text();
 let data={};try{data=JSON.parse(raw)}catch{data={raw:raw.slice(0,250)}}
 if(!cookie&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
 return {status:response.status,data};
}
async function ok(path,opts={}){
 const r=await api(path,opts);
 assert.ok(r.status>=200&&r.status<300,path+' HTTP '+r.status+' '+JSON.stringify(r.data).slice(0,250));
 return r.data;
}
const absent=(items,labelOf,id)=>{
 assert.ok(!items.some(x=>id(x)===serverSlug),labelOf+' must exclude reserved-domain fixture '+serverSlug);
};
try{
 const release=await ok('/api/status');
 const expectedSha=process.env.FOUNDRY_EXPECTED_SHA||process.env.GITHUB_SHA;
 if(expectedSha)assert.equal(release.deployment.git_sha,expectedSha,'directory acceptance requires the exact deployed application-source commit');
 const signup=await api('/api/auth/register',{method:'POST',body:{email,password}});
 assert.equal(signup.status,201,'disposable fixture account registered');
 registered=true;

 const made=await ok('/api/servers/from-template',{method:'POST',body:{template_id:'hacker_news'}});
 serverId=made.server.id;serverSlug=made.server.slug;
 await ok('/api/servers/'+serverId,{method:'PATCH',body:{name:label,description:'Reserved-domain test fixture for public directory exclusion acceptance.'}});
 await ok('/api/servers/'+serverId+'/publish',{method:'POST',body:{visibility:'public'}});
 await ok('/api/servers/'+serverId+'/listing',{method:'PUT',body:{
  category:'research',
  tagline:'Hacker News reserved-domain directory exclusion fixture '+suffix,
  readme:'Synthetic CI fixture. It must remain owner-accessible but must not appear in public directory discovery.',
  docs_url:'https://github.com/HackerNews/API'
 }});

 const plain=await ok('/api/catalog?q='+encodeURIComponent(suffix));
 absent(plain.servers,'plain API catalog result',x=>x.slug);
 const discover=await ok('/api/catalog?view=discover&q='+encodeURIComponent(suffix));
 absent(discover.servers,'grouped API catalog result',x=>x.slug);
 const market=await ok('/api/marketplace?q='+encodeURIComponent(suffix));
 absent(market.listings,'Marketplace result',x=>x.slug);
 assert.equal((await api('/api/marketplace/'+serverSlug)).status,404,'fixture Marketplace detail is hidden');
 assert.equal((await api('/api/passport/'+serverSlug)).status,404,'fixture public Integration Passport is hidden');
 assert.equal((await api('/api/doctor/'+serverSlug)).status,404,'fixture public Doctor record is hidden');
 const directMcp=await fetch(base+'/mcp/'+serverSlug,{
  method:'POST',
  headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}}),
  signal:AbortSignal.timeout(15000)
 });
 assert.equal(directMcp.status,404,'reserved-domain fixture MCP endpoint is not publicly invokable by slug');

 const sdk=new Client({name:'foundry-directory-fixture-acceptance',version:'0.1.0'});
 const transport=new StreamableHTTPClientTransport(new URL(base+'/mcp/foundry'));
 try{
  await sdk.connect(transport);
  const names=(await sdk.listTools()).tools.map(t=>t.name);
  assert.ok(names.includes('search_servers')&&names.includes('get_server_tools'));
  const search=await sdk.callTool({name:'search_servers',arguments:{query:suffix}});
  assert.notEqual(search.isError,true,'MCP search_servers invocation succeeds');
  // An empty result may be a successful empty array encoded as JSON or no content.
  const resultText=search.content?.find(x=>x.type==='text')?.text||'[]';
  const results=JSON.parse(resultText);
  absent(results,'MCP search_servers result',x=>x.slug);
  const detail=await sdk.callTool({name:'get_server_tools',arguments:{slug:serverSlug}});
  assert.notEqual(detail.isError,true,'MCP get_server_tools must return a successful empty catalog for hidden fixtures');
  const toolsText=detail.content?.find(x=>x.type==='text')?.text||'[]';
  assert.deepEqual(JSON.parse(toolsText),[],'hidden fixture tool definitions are not returned');
 }finally{await sdk.close();}

 const own=await ok('/api/servers');
 assert.ok(own.servers.some(s=>s.id===serverId&&s.slug===serverSlug),'owner data and distinct server identity remain intact');
 console.log(JSON.stringify({result:'PASS',classification:'RESERVED_TEST_DOMAIN_EXCLUSION',server_slug:serverSlug,owner_record_preserved:true,plain_catalog_excluded:true,discover_catalog_excluded:true,marketplace_excluded:true,passport_excluded:true,doctor_excluded:true,mcp_search_excluded:true,mcp_tool_catalog_excluded:true}));
}finally{
 if(registered){
  const deleted=await api('/api/account',{method:'DELETE',body:{password}});
  assert.equal(deleted.status,200,'disposable fixture account and cascading test records cleaned up');
  console.log('DIRECTORY_FIXTURE_ACCOUNT_DELETED');
 }
}
