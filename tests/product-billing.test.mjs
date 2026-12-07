import test from 'node:test';
import assert from 'node:assert/strict';
import {agentCatalog,AGENT_PRICE_KEYS,deriveAgentEntitlements,affectsFoundry,foundryPlan,allCustomerSubscriptions,updateFoundrySubscription,openAgentSessions,agentPortal,overlapsPlan,agentCheckout,reconcileCompletedCheckout} from '../src/product-billing.mjs';
const env=Object.fromEntries(Object.values(AGENT_PRICE_KEYS).map((k,i)=>[k,'price_'+i]));env.STRIPE_PRICE_ID='price_foundry';
const cat=agentCatalog(env);
const sub=(price,status='active',id='sub_1')=>({id,status,collection_method:'charge_automatically',items:{data:[{price:{id:price}}],has_more:false}});
test('catalog requires seven unique IDs; no Foundry collision',()=>{assert.equal(Object.keys(cat).length,7);assert.equal(agentCatalog({}),null);assert.equal(agentCatalog({...env,STRIPE_LEAD_STARTER_PRICE_ID:env.STRIPE_PRICE_ID}),null);assert.equal(agentCatalog({...env,STRIPE_LEAD_STARTER_PRICE_ID:env.STRIPE_SALES_STARTER_PRICE_ID}),null)});
test('Lead and Sales are independent; suite grants both; highest tier wins',()=>{assert.deepEqual(deriveAgentEntitlements([sub(cat['lead-starter'])],cat),{lead:'starter',sales:null});assert.deepEqual(deriveAgentEntitlements([sub(cat['combined-professional']),sub(cat['sales-business'])],cat),{lead:'professional',sales:'business'})});
test('unknown, canceled, paused, trial and invoice-only never grant agent access',()=>{assert.deepEqual(deriveAgentEntitlements([sub('price_unknown'),sub(cat['lead-starter'],'canceled'),sub(cat['sales-starter'],'trialing'),{...sub(cat['sales-business']),pause_collection:{}},{...sub(cat['lead-business']),collection_method:'send_invoice'}],cat),{lead:null,sales:null})});
test('agent subscription does not change Foundry plan',()=>{assert.equal(affectsFoundry({data:{object:sub(cat['lead-business'])}},env.STRIPE_PRICE_ID),false);assert.equal(foundryPlan([sub(cat['lead-business'])],env.STRIPE_PRICE_ID),'free');assert.equal(foundryPlan([sub(env.STRIPE_PRICE_ID,'canceled'),sub(env.STRIPE_PRICE_ID,'active','sub_2')],env.STRIPE_PRICE_ID),'pro')});
test('price replacement can revoke prior Foundry entitlement',()=>assert.equal(affectsFoundry({data:{object:sub(cat['lead-business']),previous_attributes:{items:sub(env.STRIPE_PRICE_ID).items}}},env.STRIPE_PRICE_ID),true));
test('paginate current subscription state',async()=>{const stripe={subscriptions:{list:async p=>p.starting_after?{data:[sub('price_second','active','sub_2')],has_more:false}:{data:[sub('price_first')],has_more:true}}};assert.equal((await allCustomerSubscriptions(stripe,'cus_1')).length,2)});
test('unrelated subscription never writes account plan',async()=>{const client={query:async()=>{throw Error('unexpected write')}};assert.equal(await updateFoundrySubscription(client,{}, {data:{object:sub(cat['lead-starter'])}},env.STRIPE_PRICE_ID),false)});

test('pending subscription overlap is product-specific',()=>{assert.equal(overlapsPlan('lead-starter','sales-business'),false);assert.equal(overlapsPlan('combined-professional','sales-business'),true);assert.equal(overlapsPlan('lead-starter','lead-business'),true)});
test('only known open agent checkout sessions returned with pagination',async()=>{const stripe={checkout:{sessions:{list:async p=>p.starting_after?{data:[{id:'cs_2',mode:'subscription',metadata:{foundry_agent_plan:'sales-starter'}}],has_more:false}:{data:[{id:'cs_1',mode:'subscription',metadata:{foundry_agent_plan:'unknown'}}],has_more:true}}}};assert.deepEqual((await openAgentSessions(stripe,'cus_1',cat)).map(x=>x.plan),['sales-starter'])});
test('portal uses only the server-selected customer and canonical return',async()=>{const stripe={billingPortal:{sessions:{create:async p=>{assert.equal(p.customer,'cus_1');assert.equal(p.return_url,'https://mcp.noetfield.com/agent-billing');return {url:'https://billing.stripe.com/session/test'}}}}};assert.equal((await agentPortal(stripe,'cus_1','https://mcp.noetfield.com')).url,'https://billing.stripe.com/session/test');await assert.rejects(agentPortal(stripe,null,'https://mcp.noetfield.com'),/NO_BILLING_CUSTOMER/)});
test('cancellation and past due of one independent subscription preserve the other',()=>{const sales=sub(cat['sales-business']);for(const status of ['canceled','past_due','unpaid'])assert.deepEqual(deriveAgentEntitlements([sub(cat['lead-starter'],status),sales],cat),{lead:null,sales:'business'});assert.deepEqual(deriveAgentEntitlements([sub(cat['lead-professional']),sales],cat),{lead:'professional',sales:'business'})});

function checkoutFixture({lost=false,old=false}={}){
 const account={id:'acc_1',email:'fixture@example.com',stripe_customer_id:null};let attempts=[],sessions=[],creates=0,customerCreates=0,tail=Promise.resolve(),fail=lost;
 if(old)attempts.push({id:'old',plan:'lead-starter',session_id:null,created_at:new Date(Date.now()-26*3600000),resolved_at:null});
 const pool={connect:async()=>{let unlock;return {release(){},async query(sql,params=[]){
 if(sql.includes('pg_advisory_lock(')){const prev=tail;tail=new Promise(r=>unlock=r);await prev;return {}}
 if(sql.includes('pg_advisory_unlock(')){unlock();return {}}
 if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {};
 if(sql.startsWith('SELECT id,email'))return {rowCount:1,rows:[{...account}]};
 if(sql.startsWith('UPDATE accounts SET stripe_customer_id')){account.stripe_customer_id=params[0];return {}}
 if(sql.startsWith('SELECT * FROM agent_checkout_attempts'))return {rows:attempts.map(x=>({...x}))};
 if(sql.startsWith('INSERT INTO agent_checkout_attempts')){const x={id:'attempt_'+(attempts.length+1),plan:params[1],created_at:new Date(),session_id:null,resolved_at:null};attempts.unshift(x);return {rows:[x]}}
 if(sql.includes('SET resolved_at')){attempts.find(x=>x.id===params[0]).resolved_at=new Date();return {}}
 if(sql.includes('SET session_id')){const id=sql.includes('id::text')?params[2]:params[1];const x=attempts.find(x=>x.id===id);if(x)x.session_id=params[0];return {}}
 throw Error('Unexpected query '+sql)
 }}}};
 const stripe={customers:{create:async()=>{customerCreates++;return {id:'cus_1'}}},subscriptions:{list:async()=>({data:[],has_more:false})},checkout:{sessions:{list:async()=>({data:sessions,has_more:false}),create:async(p,o)=>{creates++;assert.equal(p.customer,'cus_1');const s={id:'cs_'+creates,url:'https://checkout.stripe.com/c/pay/test'+creates,mode:p.mode,metadata:p.metadata};sessions.push(s);if(fail){fail=false;throw Error('Lost response')}return s}}}};
 return {pool,stripe,user:account,attempts,sessions,stats:()=>({creates,customerCreates})}
}
test('concurrent same-plan checkout reuses one session and one customer',async()=>{
 const f=checkoutFixture();const run=()=>agentCheckout(f.pool,f.stripe,f.user,'lead-starter',cat,'https://mcp.noetfield.com');
 const [a,b]=await Promise.all([run(),run()]);assert.equal(a.checkout_session_id,b.checkout_session_id);assert.equal(b.reused,true);assert.deepEqual(f.stats(),{creates:1,customerCreates:1});
});
test('Foundry and Lead checkout preserve independent subscriptions and share customer identity',async()=>{
 const f=checkoutFixture();const both={...cat,'foundry-pro':env.STRIPE_PRICE_ID};
 const [a,b]=await Promise.all([agentCheckout(f.pool,f.stripe,f.user,'foundry-pro',both,'https://mcp.noetfield.com',{foundry:true}),agentCheckout(f.pool,f.stripe,f.user,'lead-starter',cat,'https://mcp.noetfield.com',{foundryPrice:env.STRIPE_PRICE_ID})]);
 assert.notEqual(a.checkout_session_id,b.checkout_session_id);assert.deepEqual(f.stats(),{creates:2,customerCreates:1});
 await assert.rejects(agentCheckout(f.pool,f.stripe,f.user,'combined-professional',cat,'https://mcp.noetfield.com'),/PENDING_CHECKOUT/);
});
test('lost checkout response recovered from Stripe open session without another create',async()=>{
 const f=checkoutFixture({lost:true});const run=()=>agentCheckout(f.pool,f.stripe,f.user,'lead-starter',cat,'https://mcp.noetfield.com');
 await assert.rejects(run(),/Lost response/);const r=await run();assert.equal(r.reused,true);assert.equal(f.attempts[0].session_id,'cs_1');assert.equal(f.stats().creates,1);
});
test('aged ambiguous attempt resolved only after open session and subscription readback',async()=>{
 const f=checkoutFixture({old:true});await agentCheckout(f.pool,f.stripe,f.user,'lead-starter',cat,'https://mcp.noetfield.com');assert.ok(f.attempts.find(x=>x.id==='old').resolved_at);assert.equal(f.stats().creates,1);
});
test('pre-upgrade Foundry checkout identified from actual line items',async()=>{
 const stripe={checkout:{sessions:{list:async()=>({data:[{id:'legacy',mode:'subscription',url:'https://checkout.stripe.com/c/pay/legacy'}],has_more:false}),listLineItems:async()=>({data:[{price:{id:env.STRIPE_PRICE_ID}}],has_more:false})}}};assert.equal((await openAgentSessions(stripe,'cus_1',{'foundry-pro':env.STRIPE_PRICE_ID}))[0].plan,'foundry-pro');
});

function completedFixture({price=env.STRIPE_PRICE_ID,status='active',bound=null,subscription='sub_1'}={}){
 const writes=[];
 const client={query:async(sql,args)=>{if(sql.startsWith('SELECT id,stripe_customer_id'))return {rowCount:1,rows:[{id:'acc_1',stripe_customer_id:bound}]};writes.push([sql,args]);return {rowCount:1}}};
 const stripe={subscriptions:{list:async()=>({data:[sub(price,status,subscription)],has_more:false})}};
 return {client,stripe,writes,session:{mode:'subscription',customer:'cus_1',subscription:'sub_1',client_reference_id:'acc_1'}};
}
test('out-of-order Foundry checkout binds recognized customer and reconciles current Pro subscription',async()=>{
 const f=completedFixture();
 assert.equal(await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat),true);
 assert.equal(f.writes.length,2);assert.deepEqual(f.writes[1][1],['pro','acc_1']);
});
test('bound agent checkout preserves Foundry Pro, unknown product and conflicting account do not bind',async()=>{
 const f=completedFixture({price:cat['lead-starter'],bound:'cus_1'});assert.equal(await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat),true);assert.equal(f.writes.length,1);
 for(const opt of [{price:'price_unrelated'},{bound:'cus_other'}]){const x=completedFixture(opt);assert.equal(await reconcileCompletedCheckout(x.client,x.stripe,x.session,env.STRIPE_PRICE_ID,cat),false);assert.equal(x.writes.length,0)}
});
test('checkout completion never grants Pro from an inactive subscription; provider visibility errors retry',async()=>{
 const f=completedFixture({status:'incomplete'});await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat);assert.deepEqual(f.writes[1][1],['free','acc_1']);
 const x=completedFixture({subscription:'sub_other'});await assert.rejects(reconcileCompletedCheckout(x.client,x.stripe,x.session,env.STRIPE_PRICE_ID,cat),/not yet visible/);assert.equal(x.writes.length,0);
});

test('public Payment Link reference cannot establish an account customer binding',async()=>{const f=completedFixture();f.session.payment_link='plink_fixture';assert.equal(await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat),false);assert.equal(f.writes.length,0)});
test('new Agent or Foundry checkout cannot attach an unbound customer at webhook time',async()=>{for(const plan of ['lead-starter','foundry-pro']){const f=completedFixture({price:plan==='foundry-pro'?env.STRIPE_PRICE_ID:cat[plan]});f.session.metadata={foundry_agent_plan:plan,foundry_checkout_attempt:'attempt_fixture'};assert.equal(await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat),false);assert.equal(f.writes.length,0)}const f=completedFixture({price:cat['lead-starter']});assert.equal(await reconcileCompletedCheckout(f.client,f.stripe,f.session,env.STRIPE_PRICE_ID,cat),false);assert.equal(f.writes.length,0)});
