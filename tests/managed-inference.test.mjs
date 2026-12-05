import test from 'node:test';import assert from 'node:assert/strict';import {managedReady,managedCredential,managedStatus,reserveManagedTurn,managedContextAllowed,observeManagedProvider,classifyManagedProviderStatus,MANAGED_MODEL,MANAGED_DAILY_TURNS,MANAGED_ACCOUNT_DAILY_TURNS} from '../src/managed-inference.mjs';
test('managed credentials remain server side and only free router is advertised',()=>{const env={FOUNDRY_MANAGED_OPENROUTER_KEY:'fixture-key-12345'};assert.equal(managedReady(env),true);assert.equal(managedCredential(env),'fixture-key-12345');assert.equal(managedReady({}),false);assert.throws(()=>managedCredential({}),/NOT_CONFIGURED/);const s=managedStatus(env);assert.equal(s.model,MANAGED_MODEL);assert.equal(s.provider_execution_verified,false);assert.ok(!JSON.stringify(s).includes('fixture-key'));assert.equal(MANAGED_MODEL,'openrouter/free')});
test('quota reservation is atomic and a rejected reservation stops the call',async()=>{let params;await reserveManagedTurn('owner',async(sql,p)=>{params=p;assert.match(sql,/ON CONFLICT\(day\) DO UPDATE/);assert.match(sql,/WHERE chat_managed_daily.turns/);return {rowCount:1}});assert.deepEqual(params,['owner',MANAGED_DAILY_TURNS,MANAGED_ACCOUNT_DAILY_TURNS]);await assert.rejects(()=>reserveManagedTurn('owner',async()=>({rowCount:0})),/DAILY_LIMIT/)});
test('managed context size is bounded',()=>{assert.ok(managedContextAllowed([{role:'user',content:'hello'}]));assert.equal(managedContextAllowed([{role:'user',content:'x'.repeat(49000)}]),false)});

test('managed readiness distinguishes configuration from recent real inference or upstream rejection',()=>{
 const env={FOUNDRY_MANAGED_OPENROUTER_KEY:'fixture-key-12345'},now=1000000;
 assert.equal(classifyManagedProviderStatus(401),'authorization_failed');assert.equal(classifyManagedProviderStatus(403),'authorization_failed');assert.equal(classifyManagedProviderStatus(429),'rate_limited');
 observeManagedProvider('authorization_failed',now);
 assert.equal(managedStatus(env,now).observed_state,'authorization_failed');assert.equal(managedStatus(env,now).provider_execution_verified,false);
 assert.equal(managedStatus({},now).observed_state,'not_configured');
 observeManagedProvider('inference_succeeded',now);
 assert.equal(managedStatus(env,now).provider_execution_verified,true);
 assert.equal(managedStatus(env,now+300000).observed_state,'unverified');
 assert.ok(!JSON.stringify(managedStatus(env,now)).includes('fixture-key'));
});
