import test from 'node:test';import assert from 'node:assert/strict';import {allowedAgentOperation,runAgentOperation} from '../src/agent-product-workspace.mjs';
test('product access cannot cross entitlements or invoke external dispatch',()=>{assert.equal(allowedAgentOperation({lead:'starter'},'sales','classify_reply'),false);assert.equal(allowedAgentOperation({lead:'starter'},'lead','understand_company'),true);assert.equal(allowedAgentOperation({sales:'business'},'sales','send_email'),false)});
test('fixed upstream origin and operation',async()=>{const result=await runAgentOperation({product:'lead',operation:'understand_company',args:{domain:'example.com'},fetcher:async(url,o)=>{assert.equal(url,'https://lead-agent.noetfield.com/api/run');assert.equal(o.redirect,'error');return Response.json({ok:true})}});assert.deepEqual(result,{ok:true});await assert.rejects(runAgentOperation({product:'https://example.com',operation:'understand_company',args:{}}),/INVALID_AGENT_REQUEST/)});

test('upstream failure payloads are never counted as completed operations',async()=>{for(const payload of [{ok:false},{error:'upstream failure'},{isError:true},[]])await assert.rejects(runAgentOperation({product:'sales',operation:'classify_reply',args:{message:'fixture'},fetcher:async()=>Response.json(payload)}),/INVALID_AGENT_RESPONSE/)});

import {agentMonthlyLimit,agentWorkspaceUsage,reserveAgentWorkspaceRun} from '../src/agent-product-workspace.mjs';
test('monthly limits are tier-specific and independent of the other product',async()=>{
 assert.equal(agentMonthlyLimit('starter'),300);assert.equal(agentMonthlyLimit('professional'),1000);assert.equal(agentMonthlyLimit('business'),3000);assert.throws(()=>agentMonthlyLimit('free'),/INVALID_AGENT_TIER/);
 const usage=await agentWorkspaceUsage(async(sql,params)=>{assert.deepEqual(params,['account','lead']);assert.match(sql,/AT TIME ZONE 'UTC'/);return {rows:[{completed:299,running:1,resets_at:'2027-01-01'}]}},'account','lead','starter');
 assert.equal(usage.remaining_calls,0);assert.equal(usage.successful_calls_this_month,299);assert.equal(usage.monthly_limit,300);
});
test('reservation uses account-product transaction lock and counts inflight capacity before admission',async()=>{
 function fixture(completed,running){let commands=[];return {commands,pool:{connect:async()=>({release(){commands.push('release')},async query(sql,args){commands.push(sql);if(sql.includes('advisory'))assert.deepEqual(args,['agent-workspace:account:sales']);if(sql.includes('count(*)'))return {rows:[{completed,running,resets_at:'2027-01-01'}]};if(sql.startsWith('INSERT'))return {rows:[{id:'run'}]};return {rows:[]}}})}}}
 const full=fixture(299,1);await assert.rejects(reserveAgentWorkspaceRun(full.pool,'account','sales','starter','classify_reply'),e=>e.code==='AGENT_MONTHLY_LIMIT'&&e.usage.remaining_calls===0);assert.ok(full.commands.includes('ROLLBACK'));assert.ok(!full.commands.some(x=>x.startsWith('INSERT')));
 const ready=fixture(298,1);assert.equal(await reserveAgentWorkspaceRun(ready.pool,'account','sales','starter','classify_reply'),'run');assert.ok(ready.commands.findIndex(x=>x.includes('advisory'))<ready.commands.findIndex(x=>x.includes('count(*)')));assert.ok(ready.commands.includes('COMMIT'));
});
