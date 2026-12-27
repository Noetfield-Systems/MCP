import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import express from 'express';
import pg from 'pg';
import {keyGrant,externalOperationScope} from '../src/agent-access.mjs';

const database = process.env.FOUNDRY_SECURE_ACCESS_TEST_DATABASE_URL;
test('external grants authorize exactly one operation and expire quickly',()=>{
 const scope = externalOperationScope(randomUUID(),'get_record');
 assert.deepEqual(keyGrant({scopes:[scope]}),{scopes:[scope],expiresIn:3600});
 assert.throws(()=>keyGrant({scopes:[scope,'managed:invoke']}),/INVALID_KEY_SCOPES/);
 assert.throws(()=>keyGrant({scopes:[scope],expires_in_seconds:86401}),/INVALID_KEY_EXPIRY/);
});

test('external connection HTTP lifecycle against PostgreSQL with a fixture MCP adapter',{skip:!database},async t=>{
 const admin = new pg.Client({connectionString:database});
 await admin.connect();
 const schema = 'access_'+randomBytes(8).toString('hex');
 t.after(async()=>{
  try { await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE'); } finally { await admin.end(); }
 });
 await admin.query('CREATE SCHEMA '+schema);
 const url = new URL(database);
 url.searchParams.set('options','-c search_path='+schema);
 process.env.DATABASE_URL=url.href;
 process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY=randomBytes(32).toString('hex');
 const {initDb,pool,q,readKey,requireAuth} = await import('../src/db.mjs');
 const {externalSourceRouter,openExternalSource} = await import('../src/external-mcp.mjs');
 const {externalAccessRouter} = await import('../src/external-access.mjs');
 const {sha} = await import('../src/security.mjs');
 t.after(()=>pool.end());
 await initDb();
 await initDb();
 const owner = randomUUID(), stranger = randomUUID();
 for(const id of [owner,stranger])await q('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@example.invalid','disabled']);
 const session = randomBytes(32).toString('hex');
 await q("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[sha(session),owner]);

 const first = randomBytes(24).toString('hex'), replacement = randomBytes(24).toString('hex');
 const fixtureTools = [
  {name:'get_record',contract:'fixture-v1',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}},
  {name:'get_other',contract:'fixture-other',inputSchema:{type:'object',properties:{}}}
 ];
 let opened=0, invocations=0, accepted=first, beforeToolList;
 const open = async(endpoint,secret)=>{
  opened++;
  assert.equal(endpoint,'https://example.invalid/mcp');
  if(secret!==accepted)throw Error(secret);
  if(beforeToolList) await beforeToolList();
  return {tools:fixtureTools,close:async()=>{},run:async(name,args)=>{
   assert.equal(name,'get_record');
   assert.deepEqual(args,{id:'record-1'});
   invocations++;
   return {content:[{type:'text',text:'provider reflected '+secret}]};
  }};
 };
 const app=express().use(express.json(),externalSourceRouter({auth:requireAuth,open}),
  externalAccessRouter({readKey,open:(tenant,source,signal,options)=>openExternalSource(tenant,source,signal,{...options,open})}));
 const server=app.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 async function call(path,{method='GET',body,credential,cookie=false}={}){
  const response=await fetch('http://127.0.0.1:'+server.address().port+path,{
   method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:'mcpf_session='+session}:{}),...(credential?{Authorization:'Bearer '+credential}:{})},
   body:body?JSON.stringify(body):undefined
  });
  const raw=await response.text();
  assert.equal(response.headers.get('cache-control'),'no-store');
  for(const secret of [first,replacement])assert.ok(!raw.includes(secret),'credential in HTTP response');
  return {status:response.status,body:JSON.parse(raw)};
 }
 const path='/api/external-mcp';
 const registration={name:'Fixture',endpoint:'https://example.invalid/mcp',auth_kind:'bearer',api_key:first};
 assert.equal((await call(path,{method:'POST',body:registration})).status,401);
 const discovery=await call(path,{method:'POST',body:registration,cookie:true});
 assert.equal(discovery.status,200);
 const saved=await call(path,{method:'POST',body:{...registration,expected_contract:discovery.body.contract,selected_tools:['get_record','get_other']},cookie:true});
 assert.equal(saved.status,201);
 const source=saved.body.source.slice(9);
 const scope=externalOperationScope(source,'get_record');
 const op=path+'/'+source+'/operations/get_record';
 const rotate=path+'/'+source+'/credential';
 async function agent(tenant,scopes) {
  const id=randomUUID(), credential='fdy_'+randomBytes(24).toString('hex');
  await q("INSERT INTO api_keys(id,owner_id,token_hash,prefix,label,scopes,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 hour')",
   [id,tenant,sha(credential),'fdy_fixture','Fixture',scopes]);
  return {id,credential};
 }
 const {credential}=await agent(owner,[scope]);
 const wrong=await agent(stranger,[scope]);
 const legacy=await agent(owner,null);
 assert.equal((await call(op,{cookie:true})).status,401);
 assert.equal((await call(op,{credential:wrong.credential})).status,404);
 assert.equal((await call(op,{credential:legacy.credential})).status,403);
 assert.equal((await call(op.replace('get_record','get_other'),{credential})).status,403);
 assert.equal(opened,2,'denied requests must not open an authenticated connector');
 assert.equal((await call(op,{credential})).body.registered,true);

 const execute={method:'POST',credential,body:{arguments:{id:'record-1'}}};
 const firstRead=await call(op,execute);
 assert.equal(firstRead.status,200);
 const receipt=firstRead.body.receipt;
 assert.equal(receipt.state,'provider_success');
 assert.deepEqual((await call(op+'/receipts/'+receipt.id,{credential})).body.receipt,receipt);
 assert.equal((await call(op+'/receipts/'+receipt.id,{credential:wrong.credential})).status,404);
 const rejected=await call(rotate,{method:'PATCH',body:{api_key:replacement,credential_version:1},cookie:true});
 assert.equal(rejected.body.error,'EXTERNAL_MCP_UNAVAILABLE');
 assert.equal((await call(op,execute)).status,200);
 accepted=replacement;
 const changes=await Promise.all([1,2].map(()=>call(rotate,{method:'PATCH',body:{api_key:replacement,credential_version:1},cookie:true})));
 assert.deepEqual(changes.map(change=>change.status).sort(),[200,409]);
 const rotated=await call(op,execute);
 assert.equal(rotated.body.receipt.source_revision,2);
 assert.equal(rotated.body.receipt.state,'provider_success');
 const stored=(await q('SELECT token_cipher,credential_version FROM external_mcp_sources WHERE id=$1',[source])).rows[0];
 assert.equal(stored.credential_version,2);
 assert.match(stored.token_cipher,/^v1\./);
 assert.ok(!stored.token_cipher.includes(replacement));

 const pending=await agent(owner,[scope]);
 beforeToolList=async()=>{await q('UPDATE api_keys SET revoked_at=now() WHERE id=$1',[pending.id]);};
 assert.equal((await call(op,{...execute,credential:pending.credential})).body.receipt.state,'denied');
 beforeToolList=null;
 assert.equal(invocations,3);
 assert.equal((await call(path+'/'+source,{method:'DELETE',cookie:true})).body.removed,true);
 assert.equal((await call(op,execute)).status,404);
 assert.equal((await q('SELECT count(*)::int AS n FROM external_mcp_sources WHERE id=$1',[source])).rows[0].n,0);
 const audit=(await q('SELECT event,state FROM external_access_events WHERE source_id=$1 ORDER BY created_at',[source])).rows;
 assert.deepEqual(audit.map(a=>a.event),['register','execute','execute','rotate','execute','execute','revoke']);
 assert.equal(audit.filter(a=>a.state==='provider_success').length,3);
});
