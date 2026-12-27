import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,generateKeyPairSync,createPublicKey,verify} from 'node:crypto';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import express from 'express';
import pg from 'pg';
import {secureAccessSigner,secureAccessCanonical,secureAccessVerificationKeys} from '../src/secure-access-signing.mjs';

const database=process.env.FOUNDRY_SECURE_ACCESS_TEST_DATABASE_URL;
const makeSigner=()=>{
 const {privateKey}=generateKeyPairSync('ed25519');
 return secureAccessSigner(privateKey.export({type:'pkcs8',format:'der'}).toString('base64url'));
};
function assertSignature(envelope,key){
 assert.equal(key.key_id,envelope.key_id);
 const publicKey=createPublicKey({key:Buffer.from(key.public_key,'base64url'),type:'spki',format:'der'});
 const signature=Buffer.from(envelope.signature,'base64url');
 assert.ok(verify(null,Buffer.from(secureAccessCanonical(envelope.receipt)),publicKey,signature));
 assert.equal(verify(null,Buffer.from(secureAccessCanonical({...envelope.receipt,state:'tampered'})),publicKey,signature),false);
}

test('published mock implements the approval and independently verifiable receipt contract',async t=>{
 const processMock=spawn(process.execPath,['scripts/mock-secure-access-v1.mjs'],{stdio:['ignore','pipe','inherit']});
 const stopped=once(processMock,'exit');
 t.after(async()=>{processMock.kill();await stopped});
 const lines=createInterface({input:processMock.stdout});
 const setup=await Promise.race([once(lines,'line').then(([line])=>JSON.parse(line)),stopped.then(()=>{throw Error('Mock terminated')})]);
 const base=setup.origin+'/api/secure-access/v1';
 const call=(path,credential,body)=>fetch(base+path,{method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const {project_id,workload_id,source_id,operation}=setup;
 assert.equal((await call('/grants',setup.fixture_operator,{project_id,workload_id,source_id,operation})).status,201);
 const request={request_id:randomUUID(),workflow_id:randomUUID(),arguments:{record:'synthetic'}};
 const approval=await (await call('/approvals',setup.fixture_workload,request)).json();
 await call('/review/'+request.request_id,setup.fixture_operator,{decision:'approve',binding_sha256:approval.binding_sha256});
 const signed=await (await call('/approvals/'+request.request_id+'/execute',setup.fixture_workload,{arguments:request.arguments})).json();
 const key=await (await call('/verification-key',null)).json();
 assertSignature(signed,key);
 assert.equal(signed.receipt.verification,'no_provider_result');
 assert.equal(signed.receipt.binding.workflow_id,request.workflow_id);
});

test('v1 release gate covers credential canaries, tenant and project isolation, durable approvals and signed receipts',{skip:!database},async t=>{
 const admin=new pg.Client({connectionString:database});
 await admin.connect();
 const schema='governed_'+randomBytes(8).toString('hex');
 await admin.query('CREATE SCHEMA '+schema);
 const url=new URL(database);
 url.searchParams.set('options','-c search_path='+schema);
 process.env.DATABASE_URL=url.href;
 process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY=randomBytes(32).toString('hex');
 const {initDb,pool,q,readKey,requireAuth}=await import('../src/db.mjs');
 const {initSecureAccessV1,secureAccessV1Router}=await import('../src/secure-access-v1.mjs');
 const {initNativeChat}=await import('../src/native-chat.mjs');
 const {initWorkspaceAssets}=await import('../src/workspace-assets.mjs');
 const {openExternalSource}=await import('../src/external-mcp.mjs');
 const {encryptUpstreamKey}=await import('../src/upstream.mjs');
 const {sha}=await import('../src/security.mjs');
 const {outboundAccessToken,encryptToken,exchangeOutbound,revokeOutboundConnection,outboundProviders}=await import('../src/oauth.mjs');
 process.env.PUBLIC_URL='https://foundry.example';
 process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=randomBytes(32).toString('hex');
 const providerConfig={authorization_url:'https://issuer.example/authorize',token_url:'https://issuer.example/token',
  revocation_url:'https://issuer.example/revoke',api_origin:'https://fixture.example',client_id:'test-client',
  client_secret:randomBytes(24).toString('hex'),scope:'read'};
 process.env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON=JSON.stringify({
  fixture:providerConfig,invalid:{...providerConfig,revocation_url:'https://wrong.example/revoke'}
 });
 assert.equal(outboundProviders().invalid,undefined);
 let server,root;
 const stop=async()=>{if(server){await new Promise(resolve=>server.close(resolve));server=null}};
 t.after(async()=>{
  await stop();await pool.end();
  try{await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')}finally{await admin.end()}
 });
 await initDb();await initNativeChat();await initWorkspaceAssets();await initSecureAccessV1();
 await initSecureAccessV1();
 const owner=randomUUID(),other=randomUUID(),project=randomUUID(),otherProject=randomUUID(),secondProject=randomUUID();
 const source=randomUUID(),secondSource=randomUUID(),workload=randomUUID();
 const cookie=randomBytes(24).toString('hex'),otherCookie=randomBytes(24).toString('hex');
 const providerCanary=randomBytes(32).toString('hex');
 const argumentCanary=randomBytes(24).toString('hex');
 const safeArgs={id:argumentCanary};
 const name='get_record';
 const tools=[{name,contract:'fixture-v1',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}}];
 const endpoint='https://fixture.example/mcp';
 for(const [tenant,sid] of [[owner,cookie],[other,otherCookie]]){
  await q('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3)',[tenant,tenant+'@example.invalid','disabled']);
  await q("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[sha(sid),tenant]);
 }
 for(const [id,tenant] of [[project,owner],[secondProject,owner],[otherProject,other]])await q(
  'INSERT INTO chat_projects(id,owner_id,name) VALUES($1,$2,$3)',[id,tenant,'Synthetic project']);
 for(const [id,tenant] of [[source,owner],[secondSource,other]])await q(`INSERT INTO external_mcp_sources
  (id,owner_id,name,endpoint,auth_kind,token_cipher,tools) VALUES($1,$2,'Fixture',$3,'bearer',$4,$5)`,
  [id,tenant,endpoint,encryptUpstreamKey(providerCanary,id,'fixture.example'),JSON.stringify(tools)]);
 const initialAccess=randomBytes(24).toString('hex'),initialRefresh=randomBytes(24).toString('hex');
 const freshAccess=randomBytes(24).toString('hex'),freshRefresh=randomBytes(24).toString('hex');
 await q(`INSERT INTO oauth_connections(account_id,provider,access_cipher,refresh_cipher,scopes,expires_at)
  VALUES($1,'fixture',$2,$3,'read',now()-interval '1 second')`,
  [owner,encryptToken(initialAccess,owner,'fixture'),encryptToken(initialRefresh,owner,'fixture')]);
 let refreshCalls=0;
 const oauthFixture=async(url,options)=>{
  assert.equal(url,'https://issuer.example/token');assert.equal(options.redirect,'error');
  assert.equal(options.body.get('refresh_token'),initialRefresh);refreshCalls++;
  return Response.json({access_token:freshAccess,refresh_token:freshRefresh,expires_in:3600,scope:'read'});
 };
 const refreshed=await Promise.all([1,2].map(()=>outboundAccessToken(owner,'fixture',['read'],
  {exchange:(id,form)=>exchangeOutbound(id,form,oauthFixture)})));
 assert.deepEqual(refreshed,[freshAccess,freshAccess]);assert.equal(refreshCalls,1);
 const storedConnection=(await q("DELETE FROM oauth_connections WHERE account_id=$1 AND provider='fixture' RETURNING access_cipher,refresh_cipher",[owner])).rows[0];
 const revoked=[];
 assert.equal(await revokeOutboundConnection(owner,'fixture',storedConnection,async(url,options)=>{
  assert.equal(url,'https://issuer.example/revoke');assert.equal(options.redirect,'error');
  revoked.push([options.body.get('token_type_hint'),options.body.get('token')]);
  return new Response(null,{status:200});
 }),'accepted');
 assert.deepEqual(revoked,[['refresh_token',freshRefresh],['access_token',freshAccess]]);
 assert.equal(await revokeOutboundConnection(owner,'fixture',storedConnection,async()=>new Response(null,{status:503})),'unconfirmed');
 const signer=makeSigner(), canaries=[cookie,otherCookie,providerCanary,argumentCanary,initialAccess,initialRefresh,freshAccess,freshRefresh,providerConfig.client_secret];
 let calls=0,opens=0, failCompletion=false, unavailableProvider=false, expireDuringOpen;
 const connector=async(target,secret,_signal,{beforeToolDispatch})=>{
  assert.equal(target,endpoint);assert.equal(secret,providerCanary);opens++;
  if(expireDuringOpen)await q("UPDATE secure_access_approvals SET expires_at=now()-interval '1 second' WHERE id=$1",[expireDuringOpen]);
  return {tools,close:async()=>{},run:async(tool,args)=>{
   if(!await beforeToolDispatch({name:tool,arguments:args}))throw Error('EXTERNAL_DISPATCH_DENIED');
   assert.equal(await beforeToolDispatch({name:tool,arguments:args}),false,'transport replay must not dispatch');
   assert.equal(tool,name);assert.deepEqual(args,safeArgs);calls++;
   if(unavailableProvider)throw Error(providerCanary+' '+argumentCanary);
   return {content:[{type:'text',text:providerCanary+' '+argumentCanary}]};
  }};
 };
 async function restart(activeSigner=signer,options={}){
  await stop();
  const query=(sql,args)=>{
   if(failCompletion&&sql.includes('WITH completed AS'))throw Error(providerCanary);
   return q(sql,args);
  };
  const app=express().use(express.json(),secureAccessV1Router({auth:requireAuth,readKey,query,signer:activeSigner,...options,
   open:(tenant,ref,signal,options)=>openExternalSource(tenant,ref,signal,{...options,open:connector})}));
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  root='http://127.0.0.1:'+server.address().port;
 }
 function safe(raw){for(const canary of canaries)assert.ok(!raw.includes(canary),'secret canary appeared outside the trusted path')}
 async function call(path,{body,agent,session,origin=true,allowSecret=false}={}){
  const response=await fetch(root+'/api/secure-access/v1'+path,{method:body?'POST':'GET',
   headers:{'Content-Type':'application/json',...(agent?{Authorization:'Bearer '+agent}:{}),
    ...(session?{Cookie:'mcpf_session='+session}:{}),...(origin?{Origin:root}:{})},body:body?JSON.stringify(body):undefined});
  assert.equal(response.headers.get('cache-control'),'no-store');
  const raw=await response.text();
  if(!allowSecret)safe(raw);
  return {status:response.status,body:JSON.parse(raw)};
 }
 const grantRequest={workload_id:workload,project_id:project,source_id:source,operation:name};
 async function grant(session,overrides={}){
  const created=await call('/grants',{session,body:{...grantRequest,...overrides},allowSecret:true});
  assert.equal(created.status,201);
  canaries.push(created.body.secret);
  return created.body;
 }
 const input=()=>({request_id:randomUUID(),workflow_id:randomUUID(),arguments:safeArgs});
 async function stage(agent,request){
  const response=await call('/approvals',{agent,body:request});
  assert.equal(response.status,201);
  return response.body;
 }
 const review=(request,proposal,session=cookie)=>call('/review/'+request.request_id,
  {session,body:{decision:'approve',binding_sha256:proposal.binding_sha256}});
 const run=(request,agent,args=safeArgs)=>call('/approvals/'+request.request_id+'/execute',{agent,body:{arguments:args}});
 await restart(null);
 assert.equal((await call('/grants',{session:cookie,body:grantRequest})).body.error,'SIGNER_UNAVAILABLE');
 await restart();
 assert.equal((await call('/grants',{session:cookie,body:grantRequest,origin:false})).status,403);
 assert.equal((await call('/grants',{session:otherCookie,body:grantRequest})).status,404);
 assert.equal((await call('/grants',{session:cookie,body:{...grantRequest,source_id:secondSource}})).status,404);
 const a=await grant(cookie),b=await grant(otherCookie,{project_id:otherProject,source_id:secondSource});
 assert.equal(await readKey('Bearer '+a.secret),null);
 assert.equal(await readKey('Bearer '+a.secret,'https://mcp.noetfield.com/mcp/foundry'),null);
 const differentProject=await grant(cookie,{project_id:secondProject});
 const differentWorkload=await grant(cookie,{workload_id:randomUUID()});
 const request=input(), proposed=await stage(a.secret,request);
 assert.equal((await call('/approvals',{agent:a.secret,body:request})).status,200);
 assert.equal((await call('/approvals',{agent:a.secret,body:{...request,workflow_id:randomUUID()}})).status,409);
 assert.equal((await call('/approvals',{body:request})).status,401);
 assert.equal((await call('/review',{agent:a.secret})).status,403);
 assert.equal((await call('/review/'+request.request_id,{session:cookie,origin:false,body:{decision:'approve',binding_sha256:proposed.binding_sha256}})).status,403);
 assert.equal((await review(request,proposed,otherCookie)).status,404);
 assert.equal((await call('/review',{session:otherCookie})).body.approvals.length,0);
 for(const agent of [b.secret,differentProject.secret,differentWorkload.secret]){
  assert.equal((await call('/approvals/'+request.request_id,{agent})).status,404);
  assert.equal((await run(request,agent)).status,404);
 }
 assert.equal((await run(request,a.secret)).status,409);
 assert.equal(opens,0);
 assert.equal((await review(request,proposed)).status,200);
 assert.equal((await review(request,proposed)).status,409);
 await restart();
 assert.equal((await call('/approvals/'+request.request_id,{agent:a.secret})).body.state,'approved');
 assert.equal((await run(request,a.secret,{id:'changed'})).body.error,'BINDING_CHANGED');
 const competing=await Promise.all([run(request,a.secret),run(request,a.secret)]);
 assert.ok(competing.every(r=>[200,202].includes(r.status)));
 assert.equal(calls,1);
 const verified=(await call('/approvals/'+request.request_id+'/execution',{agent:a.secret})).body;
 const originalKey=(await call('/verification-key')).body;
 assertSignature(verified,originalKey);
 const nextSigner=makeSigner(),retiredKeys=secureAccessVerificationKeys(JSON.stringify([originalKey.public_key]));
 await restart(nextSigner,{retiredKeys});
 assert.notEqual((await call('/verification-key')).body.key_id,originalKey.key_id);
 assertSignature(verified,(await call('/verification-key/'+originalKey.key_id)).body);
 assert.equal((await call('/verification-key/'+randomBytes(32).toString('hex'))).status,404);
 await restart();
 assert.equal(verified.receipt.binding.workflow_id,request.workflow_id);
 assert.equal(verified.receipt.state,'provider_success');
 assert.equal(verified.receipt.verification,'authenticated_mcp_response');
 const audit=(await q('SELECT * FROM external_access_events WHERE id=$1',[verified.receipt.audit_id])).rows[0];
 assert.equal(audit.key_id,a.key_id);assert.equal(audit.owner_id,owner);assert.equal(audit.state,'provider_success');

 const expired=input();
 const old=await stage(a.secret,expired);
 await q("UPDATE secure_access_approvals SET expires_at=now()-interval '1 second' WHERE id=$1",[expired.request_id]);
 assert.equal((await review(expired,old)).status,409);
 assert.equal((await call('/approvals/'+expired.request_id,{agent:a.secret})).body.state,'expired');

 const failure=input();await review(failure,await stage(a.secret,failure));
 unavailableProvider=true;
 const failed=await run(failure,a.secret);
 unavailableProvider=false;
 assert.equal(failed.body.receipt.verification,'no_provider_result');
 assert.equal(failed.body.receipt.state,'outcome_unknown');
 assertSignature(failed.body,(await call('/verification-key')).body);

 const interrupted=input();
 await review(interrupted,await stage(a.secret,interrupted));
 failCompletion=true;
 assert.equal((await run(interrupted,a.secret)).status,503);
 failCompletion=false;
 await restart();
 const unknown=await run(interrupted,a.secret);
 assert.equal(unknown.status,202);
 assert.equal(unknown.body.state,'outcome_unknown');
 assert.equal((await call('/approvals/'+interrupted.request_id+'/execution',{agent:a.secret})).body.audit_id,unknown.body.audit_id);
 assert.equal(calls,3);

 const delayed=input();await review(delayed,await stage(a.secret,delayed));
 expireDuringOpen=delayed.request_id;
 assert.equal((await run(delayed,a.secret)).body.receipt.state,'denied');
 expireDuringOpen=null;
 assert.equal(calls,3);

 const rotated=input();await review(rotated,await stage(a.secret,rotated));
 await q('UPDATE external_mcp_sources SET revision=revision+1 WHERE id=$1',[source]);
 assert.equal((await run(rotated,a.secret)).body.error,'BINDING_CHANGED');
 assert.equal(calls,3);
 await q("UPDATE api_keys SET revoked_at=now() WHERE id=$1",[a.key_id]);
 assert.equal((await run(request,a.secret)).status,401);
 const renewed=await grant(cookie);
 assert.equal((await run(request,renewed.secret)).body.signature,verified.signature);
 const previousEpoch=input();
 await review(previousEpoch,await stage(renewed.secret,previousEpoch));
 await restart(signer,{epoch:randomUUID()});
 assert.equal((await run(previousEpoch,renewed.secret)).status,401);
 const newEpoch=await grant(cookie);
 assert.equal((await run(previousEpoch,newEpoch.secret)).status,404);
 assert.equal((await call('/review',{session:cookie})).body.approvals.length,0);
 for(const table of ['api_keys','secure_access_grants','secure_access_approvals','external_access_events','external_mcp_sources']){
  const {rows}=await q('SELECT * FROM '+table);safe(JSON.stringify(rows));
 }
});
