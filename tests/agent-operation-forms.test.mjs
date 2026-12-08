import test from 'node:test';import assert from 'node:assert/strict';
import {operationForms,buildOperationArguments} from '../public/agent-operation-forms.mjs';
import {AGENT_OPERATIONS,allowedAgentOperation} from '../src/agent-product-workspace.mjs';
import {AGENT_PRICE_KEYS,agentCatalog,deriveAgentEntitlements} from '../src/product-billing.mjs';
test('all and only allowed customer operations have matching forms',()=>{
 const allowed=[...AGENT_OPERATIONS.lead,...AGENT_OPERATIONS.sales].sort();
 assert.deepEqual(Object.keys(operationForms).sort(),allowed);
 assert.equal(allowed.length,18);
 assert.equal(allowedAgentOperation({lead:'professional'},'sales','prepare_proposal'),false);
 assert.equal(allowedAgentOperation({sales:'business'},'sales','record_transition'),false);
 assert.equal(allowedAgentOperation({sales:'business'},'sales','send_email'),false);
});
test('domain-first research accepts minimal input, preserves typed fields',()=>{
 assert.deepEqual(buildOperationArguments('research_company',{domain:' example.com ',semantic:true,max_pages:'4'}),{domain:'example.com',max_pages:4,semantic:true});
 assert.deepEqual(buildOperationArguments('discover_demand',{}),{});
 assert.deepEqual(buildOperationArguments('hiring_intelligence',{provider:'ashby',board:'fixture'}),{provider:'ashby',board:'fixture'});
 assert.throws(()=>buildOperationArguments('hiring_intelligence',{provider:'unknown',board:'fixture'}),/Invalid/);
 assert.throws(()=>buildOperationArguments('research_company',{}),/required/);
 assert.throws(()=>buildOperationArguments('recommend_offer',{company:'A',workflow:'B',offerCatalog:'bad'}),/valid JSON/);
 assert.deepEqual(buildOperationArguments('classify_reply',{message:'Please send details'}),{message:'Please send details'});
});
test('each approved plan independently maps to its proper entitlement; renewal and revocation preserve isolation',()=>{
 const catalog=agentCatalog(Object.fromEntries(Object.values(AGENT_PRICE_KEYS).map((key,i)=>[key,'price_test'+i])));
 const expected={'lead-starter':{lead:'starter',sales:null},'lead-professional':{lead:'professional',sales:null},'lead-business':{lead:'business',sales:null},'sales-starter':{lead:null,sales:'starter'},'sales-professional':{lead:null,sales:'professional'},'sales-business':{lead:null,sales:'business'},'combined-professional':{lead:'professional',sales:'professional'}};
 for(const [plan,access] of Object.entries(expected)){
  const sub={status:'active',collection_method:'charge_automatically',items:{data:[{price:{id:catalog[plan]}}]}};
  assert.deepEqual(deriveAgentEntitlements([sub],catalog),access);
  assert.deepEqual(deriveAgentEntitlements([{...sub,cancel_at_period_end:true}],catalog),access);
  for(const status of ['canceled','past_due','incomplete','unpaid'])assert.deepEqual(deriveAgentEntitlements([{...sub,status}],catalog),{lead:null,sales:null});
 }
});
