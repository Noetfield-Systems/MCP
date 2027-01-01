// Cross-source qualification of new Worker edge against a network-none old
// application rebuilt from exact deployed source. Not an assertion that this
// image rebuild is byte-identical to the hosted digest; no provider touched.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {SECURITY_HEADERS} from '../src/security-headers.mjs';
registerHooks({resolve(specifier,context,next){if(specifier==='cloudflare:workers')return{url:'data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}',shortCircuit:true};return next(specifier,context);}});
const {FoundryRuntime,default:worker}=await import('../cloudflare-runtime.mjs');
const oldPath=process.env.FOUNDRY_OLD_SOURCE;
const name=process.env.FOUNDRY_OLD_CONTAINER;
if(!oldPath||!/^foundry-old-edge-fixture-ci$/.test(name||''))throw Error('exact isolated old fixture required');
const {FoundryRuntime:OldRuntime,default:oldWorker}=await import(pathToFileURL(resolve(oldPath,'cloudflare-runtime.mjs')).href);
const key='fixture-only-private-old-edge-00000000000000000';
const sid='fixture-owner-session-not-a-live-credential';
const owner='9569fd3d-d982-4dd8-b474-db1158ca38fd';
function inside(code,input=''){
 const r=spawnSync('docker',['exec','-i',name,'node','--input-type=module','-e',code],{input,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024});
 if(r.status!==0)throw Error('OLD_LOCAL_IMAGE_EXEC_FAILED: '+r.stderr.slice(0,250));
 return JSON.parse(r.stdout);
}
const bridge=async(input,init={})=>{
 const req=typeof input==='string'?new Request(input,init):input;
 const body=req.body?Buffer.from(await req.arrayBuffer()).toString('base64'):null;
 const wire=inside(`
 import {readFileSync} from 'node:fs';
 const p=JSON.parse(readFileSync(0,'utf8'));
 const r=await fetch('http://127.0.0.1:3000'+p.path,{method:p.method,headers:p.headers,redirect:'manual',...(p.body?{body:Buffer.from(p.body,'base64')}:{})});
 const body=Buffer.from(await r.arrayBuffer()).toString('base64');
 console.log(JSON.stringify({status:r.status,headers:Object.fromEntries(r.headers),body}));
 `,JSON.stringify({path:new URL(req.url).pathname+new URL(req.url).search,method:req.method,headers:Object.fromEntries(req.headers),body}));
 return new Response(req.method==='HEAD'||[204,304].includes(wire.status)?null:Buffer.from(wire.body,'base64'),{status:wire.status,headers:wire.headers});
};
for(let i=0;i<60;i++){try{const r=await bridge('http://container/healthz',{headers:{'x-foundry-edge-key':key}});if(r.ok){await r.json();break;}if(i===59)throw Error('old source not healthy');}catch(e){if(i===59)throw e;}await new Promise(r=>setTimeout(r,500));}
inside(`
 import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';
 const p=JSON.parse((await import('node:fs')).readFileSync(0,'utf8'));const db=new DatabaseSync(process.env.FOUNDRY_DB_FILE);
 db.prepare('INSERT INTO accounts(id,email,password_hash) VALUES(?,?,?)').run(p.owner,'local-old-owner@foundry.invalid','fixture-only-not-a-login');
 db.prepare('INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update(p.sid).digest('hex'),p.owner,new Date(Date.now()+3600000).toISOString());
 db.close();console.log(JSON.stringify({seeded:true}));
 `,JSON.stringify({owner,sid}));
class Store{
 constructor(){this.map=new Map();this.writes=0;this.alarm=null;}
 async get(k){return structuredClone(this.map.get(k));}
 async put(k,v){this.writes++;this.map.set(k,structuredClone(v));}
 async getAlarm(){return this.alarm;}
 async setAlarm(v){this.alarm=v;}
 async deleteAlarm(){this.alarm=null;}
}
function container(running){return {running,starts:0,timeoutSets:0,forwarded:0,images:{base:'local-old-source'},start(){this.starts++;throw Error('PASSIVE_OR_ALREADY_RUNNING_MUST_NOT_START');},async setInactivityTimeout(){this.timeoutSets++;},getTcpPort(){return{fetch:async(...args)=>{this.forwarded++;return bridge(...args);}}}};}
const setup=(Ctor,outer,running)=>{
 const storage=new Store(),c=container(running),env={FOUNDRY_EDGE_ACTIVE:true,FOUNDRY_EDGE_INTERNAL_KEY:key};
 const instance=new Ctor({storage,container:c,blockConcurrencyWhile:fn=>fn()},env);
 env.FOUNDRY={getByName(){return{fetch:req=>instance.fetch(req)};}};
 return {storage,c,call:(path,method='GET',headers={},body)=>outer.fetch(new Request('https://mcp.noetfield.com'+path,{method,headers:{'CF-Connecting-IP':'203.0.113.20',...headers},...(body?{body:JSON.stringify(body)}:{})}),env)};
};
const sleeping=setup(FoundryRuntime,worker,false),active=setup(FoundryRuntime,worker,true),baseline=setup(OldRuntime,oldWorker,true);
const oldCommerce=await baseline.call('/api/agent-commerce');assert.equal(oldCommerce.status,200);const expected=await oldCommerce.json();
const edgeCommerce=await sleeping.call('/api/agent-commerce');assert.equal(edgeCommerce.status,200);assert.deepEqual(await edgeCommerce.json(),expected);
// Application semantics and stable transport headers remain compatible. The
// security headers intentionally differ: the Worker edge now enforces the
// hardened shared policy even while the upstream image is still old.
for(const header of ['content-type','cache-control','x-content-type-options','referrer-policy','x-frame-options'])assert.equal(edgeCommerce.headers.get(header),oldCommerce.headers.get(header),header);
for(const [name,value] of Object.entries(SECURITY_HEADERS))assert.equal(edgeCommerce.headers.get(name.toLowerCase()),value,name);
assert.notEqual(edgeCommerce.headers.get('content-security-policy'),oldCommerce.headers.get('content-security-policy'),'edge hardening must override the old image CSP');
const oldHead=await baseline.call('/api/agent-commerce','HEAD'),newHead=await sleeping.call('/api/agent-commerce','HEAD');assert.equal(newHead.status,oldHead.status);assert.equal(await newHead.text(),'');
assert.equal((await sleeping.call('/server.json')).status,200);assert.equal((await sleeping.call('/.well-known/mcp/server.json')).status,307);assert.equal((await sleeping.call('/healthz')).headers.get('X-Foundry-Availability'),'asleep');
assert.equal(sleeping.c.starts,0);assert.equal(sleeping.c.forwarded,0);assert.equal(sleeping.c.timeoutSets,0);assert.equal(sleeping.storage.writes,0);assert.equal(sleeping.storage.alarm,null);
await active.call('/api/agent-commerce');assert.equal(active.c.timeoutSets,0);assert.equal(active.c.forwarded,0);assert.equal(active.c.starts,0);
const parity=async(path,method='GET',headers={},body)=>{
 const old=await baseline.call(path,method,headers,body),newer=await active.call(path,method,headers,body);
 assert.equal(newer.status,old.status,path);const a=await old.text(),b=await newer.text();assert.equal(b,a,path);return {status:newer.status,data:JSON.parse(b)};
};
assert.equal((await parity('/api/status')).status,200);
assert.equal((await parity('/api/me')).status,401);
assert.equal((await parity('/api/me','GET',{cookie:'mcpf_session=not-a-valid-fixture'})).status,401);
const me=await parity('/api/me','GET',{cookie:'mcpf_session='+sid,'x-foundry-edge-key':'untrusted-caller-value'});
assert.equal(me.status,200);assert.equal(me.data.account.id,owner);
const recommend=await parity('/api/agent-commerce/recommend','POST',{'content-type':'application/json'},{public_https:true,requires_auth:false,requires_write:false,get_tools:1,api_count:1});
assert.equal(recommend.status,200);assert.equal(recommend.data.route,'public-api-quickstart');
assert.equal((await parity('/api/agent-commerce/recommend','POST',{'content-type':'application/json'},{})).status,400);
assert.equal(active.c.starts,0);assert.equal(active.storage.alarm,null);
console.log(JSON.stringify({oldImageSourceRebuilt:true,oldSource:'1545ea0bbe1ff30ee6b1d5322889a933e872c612',networkNone:true,passiveNoStartNoForwardNoTimeoutNoWrite:true,ownerAuthenticatedReadParity:true,expiredOwnerDenied:true,spoofedEdgeKeyOverridden:true,statusParity:true,recommendationParity:true,securityHeadersIntentionallyHardened:true,recoveryNotClaimed:true,production:false,providerCall:false}));
