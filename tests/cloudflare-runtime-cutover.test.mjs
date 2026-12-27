import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Cloudflare runtime stays dormant by default and preserves required production configuration names',()=>{
 const cfg=JSON.parse(read('wrangler.json'));assert.equal(cfg.name,'mcp-foundry');assert.equal(cfg.workers_dev,false);assert.equal(cfg.preview_urls,false);assert.equal(cfg.routes,undefined);
 const worker=read('cloudflare-runtime.mjs'),server=read('src/server.mjs');
 for(const name of ["DATABASE_URL","FOUNDRY_OAUTH_ENCRYPTION_KEY","FOUNDRY_UPSTREAM_ENCRYPTION_KEY","OPENAI_APPS_CHALLENGE","FOUNDRY_OPENAI_PLUGIN_REDIRECT_URI","FOUNDRY_MANAGED_DEEPSEEK_KEY","FOUNDRY_MANAGED_CF_TOKEN","FOUNDRY_MANAGED_CF_ACCOUNT_ID","STRIPE_LEAD_STARTER_PRICE_ID","STRIPE_LEAD_PROFESSIONAL_PRICE_ID","STRIPE_LEAD_BUSINESS_PRICE_ID","STRIPE_SALES_STARTER_PRICE_ID","STRIPE_SALES_PROFESSIONAL_PRICE_ID","STRIPE_SALES_BUSINESS_PRICE_ID","STRIPE_COMBINED_PROFESSIONAL_PRICE_ID"])assert.ok(worker.includes("'"+name+"'"),name);
 assert.ok(worker.includes("!env.FOUNDRY_EDGE_ACTIVE&&!privateProbe"));assert.ok(worker.includes("X-Foundry-Runtime"));assert.ok(server.includes("if(!edgeKey)startupStepSync('workflow_recovery_start',startWorkflowRecovery)"));assert.ok(server.includes("await recoverExpiredWorkflow()"));
 for(const name of ['FOUNDRY_COMMISSION_F_BOOTSTRAP','HEAD_AGENT_COMMISSION_RUN_ID','HEAD_AGENT_READBACK_MISSION_ID'])assert.ok(!worker.includes(name),name);
});
