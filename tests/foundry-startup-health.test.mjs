import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBoundedStartupFailureServer} from '../src/foundry-startup-health.mjs';
const key='f'.repeat(48);
const quota=Error('Your account or project has exceeded the quota. secret postgres://fixture');
test('real localhost startup signal requires exact edge identity, exposes no provider secret and stops after one read',async()=>{
 const h=await createBoundedStartupFailureServer({error:quota,edgeKey:key,port:0,host:'127.0.0.1',timeoutMs:15000});
 const base='http://127.0.0.1:'+h.server.address().port;
 assert.equal((await fetch(base+'/healthz')).status,404);
 assert.equal((await fetch(base+'/normal',{headers:{'x-foundry-edge-key':key}})).status,404);
 assert.equal((await fetch(base+'/healthz',{method:'POST',headers:{'x-foundry-edge-key':key}})).status,404);
 const ok=await fetch(base+'/healthz',{headers:{'x-foundry-edge-key':key}});
 assert.equal(ok.status,503);
 assert.equal(ok.headers.get('x-foundry-startup-status'),'DATABASE_QUOTA_BLOCKED');
 const body=await ok.text();assert.ok(!body.includes('postgres://'));assert.ok(!body.includes(key));
 assert.deepEqual(JSON.parse(body),{schema:'foundry-private-startup-v1',ready:false,status:'DATABASE_QUOTA_BLOCKED',retry:false,allowEmptyFallback:false});
 assert.equal(await h.done,'DATABASE_QUOTA_BLOCKED');assert.equal(h.server.listening,false);
});
test('quota health signal times out without any authorized read; no insecure fallback',async()=>{
 assert.equal(await createBoundedStartupFailureServer({error:quota,edgeKey:'short',port:0}),null);
 assert.equal(await createBoundedStartupFailureServer({error:Error('network only'),edgeKey:key,port:0}),null);
 const h=await createBoundedStartupFailureServer({error:quota,edgeKey:key,port:0,host:'127.0.0.1',timeoutMs:20});
 assert.equal(await h.done,'DATABASE_QUOTA_BLOCKED');assert.equal(h.server.listening,false);
});
test('actual app startup sends private status only on failed bootstrap; no normal routes are opened',()=>{
 const app=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.match(app,/let startupReady=false;\s*try\{\s*await initDb\(\)/);
 assert.match(app,/if\(startupReady\)app.listen/);
 assert.match(app,/createBoundedStartupFailureServer\(\{error,edgeKey,port:Number\(port\)\}\)/);
});
