import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProviderStarter} from '../src/provider-starters.mjs';
import {writeDefinition,writeInput} from '../src/managed-write.mjs';
import {deploymentReadback,verifyDeploymentReadback} from '../src/provider-actions.mjs';
import {upstreamCredentialHeaders} from '../src/security.mjs';
const req='fixture-request-123',version='023e105f-2a42-4f8b-a1c1-73f6a2a30c0f',deployment='182bd5e5-6e1a-4fe4-a799-aa6d9a6ab26e';
test('Cloudflare action binds one Worker and verifies a provider-generated deployment',()=>{
 const p=resolveProviderStarter('cloudflare',undefined,{account_id:'a'.repeat(32),worker_name:'fixture'});
 const t=p.tools.find(t=>t.name==='deploy_worker_version');
 const d=writeInput(t,{version_id:version,request_id:req});
 assert.deepEqual(d.body,{strategy:'percentage',versions:[{version_id:version,percentage:100}]});
 const observed=deploymentReadback(JSON.stringify({success:true,result:{id:deployment}}),d.target);
 assert.equal(observed.url,d.target+'/'+deployment);
 assert.equal(verifyDeploymentReadback(JSON.stringify({success:true,result:{id:deployment,versions:d.body.versions}}),deployment,d.expected),deployment);
 assert.throws(()=>verifyDeploymentReadback(JSON.stringify({success:true,result:{id:deployment,versions:[{version_id:version,percentage:50}]}}),deployment,version));
 assert.throws(()=>writeInput(t,{version_id:'bad',request_id:req}));
 assert.throws(()=>resolveProviderStarter('cloudflare',undefined,{account_id:'a'.repeat(32),worker_name:'../other'}));
});
test('Meta action is restricted to selected campaign and two documented states',()=>{
 const t=resolveProviderStarter('meta_ads',undefined,{campaign_id:'123456789'}).tools.find(t=>t.name==='set_campaign_status');
 assert.equal(writeInput(t,{status:'PAUSED',request_id:req}).readback,'https://graph.facebook.com/v26.0/123456789?fields=id,configured_status');
 assert.throws(()=>writeInput(t,{status:'DELETED',request_id:req}));
 assert.throws(()=>writeDefinition({...t,write_policy:{...t.write_policy,readback_url:'https://graph.facebook.com/v26.0/123456790?fields=id,configured_status'}}));
});
test('n8n publish/unpublish is constrained to selected workflow and API key header',()=>{
 const tools=resolveProviderStarter('n8n','https://automation.example.com',{workflow_id:'workflow123'}).tools;
 for(const [action,expected] of [['activate',true],['deactivate',false]]){
  const t=tools.find(t=>t.name===action+'_workflow'),d=writeInput(t,{request_id:req});
  assert.equal(d.expected,expected);assert.deepEqual(d.body,{});
  assert.deepEqual(upstreamCredentialHeaders('Bearer fixture_token_123','n8n-api-key','POST',new URL(d.target)),{'X-N8N-API-KEY':'fixture_token_123'});
  assert.throws(()=>writeDefinition({...t,write_policy:{...t.write_policy,expected_value:!expected}}));
 }
 assert.throws(()=>upstreamCredentialHeaders('Bearer fixture_token_123','n8n-api-key','POST',new URL('https://automation.example.com/api/v1/credentials')));
 assert.throws(()=>resolveProviderStarter('n8n','https://automation.example.com',{workflow_id:'../credentials'}));
});
