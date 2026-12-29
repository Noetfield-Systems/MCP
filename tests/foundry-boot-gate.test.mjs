import test from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';import {DatabaseSync} from 'node:sqlite';import {randomUUID} from 'node:crypto';
registerHooks({resolve(specifier,context,next){if(specifier==='cloudflare:workers')return{url:'data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}',shortCircuit:true};return next(specifier,context);}});
const {FoundryRuntime,default:worker}=await import('../cloudflare-runtime.mjs');
const {FoundryBootGate}=await import('../src/foundry-boot-gate.mjs');
const KEY='foundry-runtime-boot-gate-v1';
const initial=Date.parse('2026-12-27T00:00:00Z');
let clock=initial;Date.now=()=>clock;globalThis.scheduler={wait:async()=>{}};
class Store{
 constructor(){this.map=new Map();this.alarm=null;this.puts=0;this.sets=0;}
 async get(k){return structuredClone(this.map.get(k));}
 async put(k,v){this.puts++;this.map.set(k,structuredClone(v));}
 async getAlarm(){return this.alarm;}
 async setAlarm(v){this.sets++;this.alarm=v;}
 async deleteAlarm(){this.alarm=null;}
}
const env={DATABASE_URL:'postgresql://synthetic.invalid',FOUNDRY_EDGE_INTERNAL_KEY:'fixture-edge',FOUNDRY_OAUTH_ENCRYPTION_KEY:'fixture',FOUNDRY_UPSTREAM_ENCRYPTION_KEY:'fixture',FOUNDRY_EDGE_PROBE_KEY:'owner-fixture',FOUNDRY_EDGE_ACTIVE:true};
const req=(path='/',method='GET',probe)=>new Request('https://mcp.noetfield.com'+path,{method,headers:probe?{'x-cf349-probe':probe}:{}});
function container(){
 const c={running:false,starts:0,destroys:0,timeoutSets:0,health:false,forward:0,recoveries:0,recoveryResponse:{running:false},recoveryOK:true,images:{base:'fixture'},start(){this.starts++;this.running=true;},async setInactivityTimeout(){this.timeoutSets++;},async destroy(){this.destroys++;this.running=false;},getTcpPort(){return{fetch:async(input)=>{
  const url=typeof input==='string'?input:input.url;
  if(url.endsWith('/healthz')){if(c.terminal){c.running=false;return new Response('',{status:503,headers:{'X-Foundry-Startup-Protocol':'foundry-private-startup-v1','X-Foundry-Startup-Status':c.terminal}});}if(!c.health)c.running=false;return new Response('',{status:c.health?200:503});}
  if(url.endsWith('/__edge/recovery')){c.recoveries++;return Response.json(c.recoveryResponse,{status:c.recoveryOK?200:503});}
  c.forward++;return new Response('fixture product',{status:c.forwardStatus??200});
 }}}};return c;
}
const runtime=(storage,c)=>new FoundryRuntime({storage,container:c,blockConcurrencyWhile:fn=>fn()},env);
const fire=async(r,s)=>{clock=s.alarm??clock;s.alarm=null;await r.alarm();};
test('ordinary public outage has one concurrent wake, durable backoff and terminal hold without idle alarm',async()=>{
 clock=initial;const s=new Store(),c=container();let r=runtime(s,c);
 const replies=await Promise.all(Array.from({length:15},()=>r.fetch(req())));
 assert.equal(c.starts,1);assert.equal(s.alarm,null);assert.ok(replies.every(p=>p.status===503&&p.headers.get('Retry-After')==='60'));
 r=runtime(s,c);assert.equal((await r.fetch(req())).status,503);assert.equal(c.starts,1);
 clock+=60000;assert.equal((await r.fetch(req())).status,503);assert.equal(c.starts,2);assert.equal(s.map.get(KEY).retryAt,clock+300000);
 clock+=300000;assert.equal((await r.fetch(req())).status,503);assert.equal(c.starts,3);
 clock+=9999999;r=runtime(s,c);const held=await r.fetch(req());assert.equal(held.status,503);assert.match(await held.text(),/authorized operator/);assert.equal(c.starts,3);assert.equal(s.alarm,null);assert.equal(c.destroys,0);
});
test('legacy existing pending alarm retries only three times then hold preserves original due; authorized kick only',async()=>{
 clock=initial;const s=new Store(),c=container();s.alarm=clock;const r=runtime(s,c);
 await fire(r,s);assert.equal(c.starts,1);assert.equal(s.map.get(KEY).pendingAt,initial);assert.equal(s.alarm,initial+60000);
 await fire(r,s);assert.equal(c.starts,2);assert.equal(s.alarm,clock+300000);
 await fire(r,s);assert.equal(c.starts,3);assert.equal(s.alarm,null);assert.equal(s.map.get(KEY).pendingAt,initial);
 assert.equal((await r.fetch(req('/__edge/kick','POST'))).status,404);assert.equal((await r.fetch(req('/__edge/kick','GET','owner-fixture'))).status,404);
 assert.equal(c.starts,3);assert.equal(s.alarm,null);
 c.health=true;assert.equal((await r.fetch(req('/__edge/kick','POST','owner-fixture'))).status,200);
 assert.equal(c.starts,3);assert.ok(s.alarm>clock);await fire(r,s);assert.equal(c.starts,4);assert.equal(c.recoveries,1);assert.equal(s.alarm,null);assert.equal(s.map.get(KEY).pendingAt,null);
});
test('public requests when healthy do not produce storage-write loop or idle alarms; actual workflow schedules genuine work',async()=>{
 clock=initial;const s=new Store(),c=container();c.health=true;const r=runtime(s,c);
 assert.equal((await r.fetch(req())).status,200);assert.equal(c.starts,1);const writes=s.puts;
 for(let i=0;i<20;i++)assert.equal((await r.fetch(req())).status,200);
 assert.equal(s.puts,writes);assert.equal(s.alarm,null);
 assert.equal((await r.fetch(req('/api/workflows/example/runs','POST'))).status,200);assert.equal(s.alarm,clock+10000);
 c.recoveryResponse={running:false,next_at:new Date(clock+90000).toISOString()};
 await fire(r,s);assert.equal(c.recoveries,1);assert.equal(s.alarm,initial+90000);
 c.running=false;c.recoveryResponse={running:false};await fire(r,s);assert.equal(c.starts,2);assert.equal(c.recoveries,2);assert.equal(s.alarm,null);
});
test('interrupted durable pre-wake attempt fails closed across restart; no repeated start',async()=>{
 clock=initial;const s=new Store(),c=container();const g=new FoundryBootGate(s,()=>clock);
 await g.schedule(clock+10000);await g.admit(true);assert.equal(s.map.get(KEY).mode,'booting');
 const r=runtime(s,c);assert.equal((await r.fetch(req())).status,503);assert.equal(c.starts,0);
 assert.equal(s.map.get(KEY).mode,'backoff');assert.equal(s.alarm,initial+60000);assert.equal(s.map.get(KEY).pendingAt,initial+10000);
});
test('recovery endpoint failures independently bounded; pending deadline remains; no platform throw retry loop',async()=>{
 clock=initial;const s=new Store(),c=container();c.health=true;c.recoveryOK=false;const r=runtime(s,c);
 await r.fetch(req('/api/workflows/example/runs','POST'));const due=s.alarm;
 await fire(r,s);await fire(r,s);await fire(r,s);
 assert.equal(c.recoveries,3);assert.equal(s.alarm,null);assert.equal(s.map.get(KEY).pendingAt,due);assert.equal(s.map.get(KEY).mode,'hold');
 c.running=false;assert.equal((await r.fetch(req())).status,503);assert.equal(c.starts,1);
});
test('new concurrent scheduling is not lost by successful earlier recovery',async()=>{
 clock=initial;const s=new Store(),g=new FoundryBootGate(s,()=>clock);await g.schedule(clock+1000);clock+=1000;s.alarm=null;
 const t=await g.beginAlarm();await g.schedule(clock+40000);await g.finishAlarm(t,null);assert.equal(s.alarm,clock+40000);assert.equal(s.map.get(KEY).pendingAt,clock+40000);
});
test('existing Worker route rejects unauthorized edge actions before DO; private authorized route is unchanged',async()=>{
 let calls=0;const mock={...env,FOUNDRY:{getByName(){return{fetch:async()=>{calls++;return new Response('ok')}}}}};
 assert.equal((await worker.fetch(req('/__edge/kick','POST'),mock)).status,404);assert.equal(calls,0);
 assert.equal((await worker.fetch(req('/__edge/kick','POST','owner-fixture'),mock)).status,200);assert.equal(calls,1);
});

test('interrupted in-flight recovery preserves exact consumed deadline and enters bounded backoff',async()=>{
 clock=initial;const s=new Store(),g=new FoundryBootGate(s,()=>clock);
 await g.schedule(clock+1000);clock+=1000;s.alarm=null;
 const ticket=await g.beginAlarm();assert.equal(s.map.get(KEY).inFlightAt,ticket.pendingAt);assert.equal(s.map.get(KEY).pendingAt,null);
 await g.schedule(clock+40000);const restarted=new FoundryBootGate(s,()=>clock);
 await assert.rejects(restarted.admit(true),/RECOVERY_BACKOFF/);
 assert.equal(s.map.get(KEY).pendingAt,ticket.pendingAt);assert.equal(s.map.get(KEY).inFlightAt,null);assert.equal(s.alarm,clock+60000);
});

test('exact existing Secure Access #302 HTTPS boundary rejects insecure protected routes before DO',async()=>{
 let calls=0;const mock={...env,FOUNDRY:{getByName(){return{fetch:async()=>{calls++;return new Response('ok')}}}}};
 for(const path of ['/api/external-mcp','/api/external-mcp/item','/api/secure-access','/api/secure-access/child','/api/keys','/api/keys/']){
  const r=await worker.fetch(new Request('http://mcp.noetfield.com'+path),mock);assert.equal(r.status,403,path);assert.equal(r.headers.get('Cache-Control'),'no-store');
 }
 assert.equal(calls,0);
 assert.equal((await worker.fetch(new Request('https://mcp.noetfield.com/api/external-mcp'),mock)).status,200);
 assert.equal(calls,1);
 assert.equal((await worker.fetch(new Request('http://mcp.noetfield.com/'),mock)).status,200);
 assert.equal(calls,2);
});

test('actual private terminal quota signal holds after one wake, preserves pending work and survives restart',async()=>{
 clock=initial;const s=new Store(),c=container();c.terminal='DATABASE_QUOTA_BLOCKED';let r=runtime(s,c);
 await r.schedule(clock+10000);const due=s.alarm;
 const result=await r.fetch(req('/mcp/foundry','POST'));assert.equal(result.status,503);assert.equal(result.headers.get('X-Foundry-Availability'),'recovery-hold');
 assert.equal(s.map.get(KEY).terminalStatus,'DATABASE_QUOTA_BLOCKED');assert.equal(s.map.get(KEY).mode,'hold');
 assert.equal(s.map.get(KEY).attempts,1);assert.equal(s.map.get(KEY).pendingAt,due);assert.equal(s.alarm,null);assert.equal(c.starts,1);
 clock+=600000;r=runtime(s,c);assert.equal((await r.fetch(req('/mcp/foundry','POST'))).status,503);assert.equal(c.starts,1);
 assert.equal(c.forward,0);assert.equal((await r.fetch(req('/__edge/kick','POST'))).status,404);
 c.terminal=null;c.health=true;assert.equal((await r.fetch(req('/__edge/kick','POST','owner-fixture'))).status,200);
 assert.equal(s.map.get(KEY).terminalStatus,null);assert.equal(c.starts,1);
});
test('unexpected terminal header value cannot bypass generic bounded recovery',async()=>{
 clock=initial;const s=new Store(),c=container();c.terminal='unrecognized-provider-error';const r=runtime(s,c);
 assert.equal((await r.fetch(req())).status,503);assert.equal(s.map.get(KEY).mode,'backoff');assert.equal(s.map.get(KEY).terminalStatus,null);assert.equal(c.starts,1);
});

test('passive health and static registry do not start, reserve or schedule any Container',async()=>{
 clock=initial;const s=new Store(),c=container(),r=runtime(s,c);
 const response=await r.fetch(req('/healthz'));assert.equal(response.status,503);
 assert.equal(response.headers.get('X-Foundry-Availability'),'asleep');
 assert.equal(c.starts,0);assert.equal(s.puts,0);assert.equal(s.alarm,null);
 assert.equal((await r.fetch(req('/healthz','POST'))).status,404);assert.equal(c.starts,0);
 let forwarded=0;const mock={...env,FOUNDRY:{getByName(){return{async fetch(){forwarded++;throw Error('must not invoke DO')}}}}};
 const manifest=await worker.fetch(req('/server.json'),mock);assert.equal(manifest.status,200);
 const doc=await manifest.json();assert.equal(doc.name,'io.github.Noetfield-Systems/mcp-foundry');
 assert.equal((await worker.fetch(req('/.well-known/mcp/server.json'),mock)).status,307);
 assert.equal(forwarded,0);
 c.running=true;c.health=true;assert.equal((await r.fetch(req('/healthz'))).status,200);
 assert.equal(c.starts,0);assert.equal(s.puts,0);assert.equal(s.alarm,null);
});
test('rejected workflow and draft-only mutations do not create recovery alarms; accepted due mutation does',async()=>{
 clock=initial;const s=new Store(),c=container();c.health=true;const r=runtime(s,c);
 c.forwardStatus=401;assert.equal((await r.fetch(req('/api/workflows/example/runs','POST'))).status,401);
 assert.equal(s.alarm,null);
 c.forwardStatus=409;assert.equal((await r.fetch(req('/api/workflows/example/runs','POST'))).status,409);assert.equal(s.alarm,null);
 c.forwardStatus=201;assert.equal((await r.fetch(req('/api/workflows','POST'))).status,201);assert.equal(s.alarm,null);
 c.forwardStatus=202;assert.equal((await r.fetch(req('/api/workflows/example/runs','POST'))).status,202);
 assert.equal(s.alarm,clock+10000);
});

test('private existing DO schedule operation is atomic on real SQLite, rolls back and never wakes Container',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const storage=new Store(),c=container();
  storage.sql={exec(sql,...args){return {toArray:()=>db.prepare(sql).all(...args)}}};
  storage.transactionSync=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`CREATE TABLE native_workflows(id text PRIMARY KEY,owner_id text,name text,nodes text,version integer);
  CREATE TABLE native_workflow_triggers(id text PRIMARY KEY,owner_id text,workflow_id text,kind text,enabled integer,next_at text,interval_minutes integer);
  CREATE TABLE native_workflow_runs(id text PRIMARY KEY,owner_id text,workflow_id text,workflow_version integer,definition text,status text,lease_id text,trigger_id text,trigger_event text,UNIQUE(trigger_id,trigger_event));
  CREATE UNIQUE INDEX one_running ON native_workflow_runs(owner_id) WHERE status='running';`);
  const owner=randomUUID(),workflow=randomUUID(),trigger=randomUUID(),run=randomUUID(),lease=randomUUID();
  db.prepare('INSERT INTO native_workflows VALUES(?,?,?,?,?)').run(workflow,owner,'fixture','[]',1);
  const due=db.prepare("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute') AS due").get().due;
  db.prepare('INSERT INTO native_workflow_triggers VALUES(?,?,?,?,?,?,?)').run(trigger,owner,workflow,'schedule',1,due,5);
  const r=runtime(storage,c),body=JSON.stringify({operation:'native-schedule-admission-v1',args:[run,lease]});
  const call=key=>r.fetch(new Request('https://mcp.noetfield.com/__db/query',{method:'POST',headers:{'content-type':'application/json',...(key?{'x-foundry-edge-key':key}:{})},body}));
  assert.equal((await call()).status,404);
  db.exec("CREATE TRIGGER abort_deadline BEFORE UPDATE ON native_workflow_triggers BEGIN SELECT RAISE(ABORT,'fixture rollback'); END;");
  assert.equal((await call(env.FOUNDRY_EDGE_INTERNAL_KEY)).status,500);
  assert.equal(db.prepare('SELECT count(*) AS n FROM native_workflow_runs').get().n,0);
  assert.equal(db.prepare('SELECT next_at FROM native_workflow_triggers').get().next_at,due);
  db.exec('DROP TRIGGER abort_deadline');
  const receipt=await (await call(env.FOUNDRY_EDGE_INTERNAL_KEY)).json();assert.equal(receipt.admitted.id,run);
  assert.equal(receipt.admitted.owner_id,owner);assert.deepEqual(receipt.admitted.definition,{name:'fixture',nodes:[]});
  assert.ok(db.prepare('SELECT next_at FROM native_workflow_triggers').get().next_at>due);
  assert.equal((await (await call(env.FOUNDRY_EDGE_INTERNAL_KEY)).json()).admitted,null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM native_workflow_runs').get().n,1);
  assert.equal(c.starts,0);assert.equal(storage.alarm,null);
 }finally{db.close();}
});

test('commerce exact reads and shared recommendation bucket do not start, reset timeout, persist or schedule',async()=>{
 clock=initial;
 const s=new Store(),c=container();c.running=true;
 const r=runtime(s,c),offer=(await import('../src/agent-commerce.mjs')).commercialOffers;
 const get=await r.fetch(req('/api/agent-commerce'));
 assert.equal(get.status,200);assert.deepEqual(await get.json(),offer());
 assert.equal(get.headers.get('Cache-Control'),'no-store');assert.equal(get.headers.get('X-Frame-Options'),'DENY');
 const head=await r.fetch(req('/api/agent-commerce','HEAD'));
 assert.equal(head.status,200);assert.equal(await head.text(),'');
 for(let i=2;i<180;i++)assert.equal((await r.fetch(req('/api/agent-commerce','HEAD'))).status,200);
 const denied=await r.fetch(req('/api/agent-commerce/recommend','POST'));
 assert.equal(denied.status,429);assert.equal(denied.headers.get('Retry-After'),'60');assert.deepEqual(await denied.json(),{error:'RATE_LIMIT'});
 assert.equal(c.starts,0);assert.equal(c.timeoutSets,0);assert.equal(c.forward,0);assert.equal(s.puts,0);assert.equal(s.alarm,null);
 clock+=60000;c.health=true;
 assert.equal((await r.fetch(req('/api/agent-commerce/recommend','POST'))).status,200);
 assert.equal(c.forward,1);assert.equal(c.timeoutSets,1);
});
