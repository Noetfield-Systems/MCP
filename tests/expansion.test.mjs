import test from 'node:test';
import assert from 'node:assert/strict';
import {generateClientInstall,generateDocsInstallLink,HOSTS} from '../public/client-config.mjs';
import {applyPilotWebhook,applyQuickstartWebhook,applyHostedAssessmentWebhook,resolvePilotCheckout} from '../src/expansion.mjs';
import {commercialOffers} from '../src/agent-commerce.mjs';

test('four host installers produce correct stable remote MCP configuration',()=>{
 assert.equal(HOSTS.length,4);
 const endpoint='https://mcp-foundry-web-production.up.railway.app/mcp/market-intelligence';
 const cursor=generateClientInstall('cursor',endpoint);
 const c=JSON.parse(cursor.text);assert.equal(c.mcpServers['market-intelligence'].url,endpoint);
 const vscode=generateClientInstall('vscode',endpoint,{privateServer:true});
 assert.equal(JSON.parse(vscode.text).servers['market-intelligence'].headers.Authorization,'Bearer YOUR_FOUNDRY_API_KEY');
 assert.equal(vscode.filename,'.vscode/mcp.json');
 const claude=generateClientInstall('claude',endpoint);
 assert.ok(claude.text.includes('claude mcp add --transport http'));
 assert.ok(claude.text.includes('market-intelligence'));
 assert.ok(generateClientInstall('generic',endpoint).text.includes('"type": "http"'));
});
test('installer rejects invalid host, non-HTTPS and path injection',()=>{
 for(const host of ['invalid','shopify'])assert.throws(()=>generateClientInstall(host,'https://example.com/mcp/abc'));
 for(const url of ['http://host/mcp/demo','https://example.com/other/path','https://example.com/mcp/a?admin=1','https://example.com/mcp/a#admin','https://user:secret@example.com/mcp/abc'])assert.throws(()=>generateClientInstall('cursor',url));
});
test('signed pilot webhook handler validates order id, matching session, exact amount and paid status',async()=>{
 const id='6b5d8234-ea0d-474b-a154-b587bcae591b';
 const item={id,amount_cents:19900,currency:'cad',stripe_checkout_session_id:'cs_live_reference',status:'checkout_pending'};
 const changes=[];
 const client={query:async(sql,args)=>{
  if(sql.includes('SELECT id,amount_cents,currency'))return {rows:[item],rowCount:1};
  changes.push({sql,args});return {rowCount:1};
 }};
 const event=(overrides={})=>({type:'checkout.session.completed',data:{object:{
  mode:'payment',payment_status:'paid',id:'cs_live_reference',currency:'cad',amount_total:19900,payment_intent:'pi_reference',
  metadata:{foundry_pilot_order_id:id},...overrides
 }}});
 assert.equal(await applyPilotWebhook(client,event()),true);
 assert.equal(changes.length,1);
 assert.match(changes[0].sql,/SET status='paid'/);
 changes.length=0;await applyPilotWebhook(client,event({amount_total:19899}));assert.equal(changes.length,0,'wrong amount does not fulfill');
 changes.length=0;await applyPilotWebhook(client,event({payment_status:'unpaid'}));assert.equal(changes.length,0,'unpaid checkout does not fulfill');
 changes.length=0;await applyPilotWebhook(client,event({id:'cs_tampered'}));assert.equal(changes.length,0,'mismatched checkout session does not fulfill');
 changes.length=0;await applyPilotWebhook(client,event({metadata:{foundry_pilot_order_id:'invalid'}}));assert.equal(changes.length,0,'unauthorized metadata does not fulfill');
});
test('exact live Quickstart payment creates an idempotent paid order without granting contact or marketing consent',async()=>{
 const offer=commercialOffers().offers.find(x=>x.id==='public-api-quickstart');
 const lead='6b5d8234-ea0d-474b-a154-b587bcae591b';
 const statements=[];
 const client={query:async(sql,args)=>{
  statements.push({sql,args});
  return sql.startsWith('SELECT id FROM pilot_leads')?{rows:[{id:lead}],rowCount:1}:{rows:[],rowCount:1};
 }};
 const session={id:'cs_live_quickstart',payment_link:offer.purchase.payment_link_id,livemode:true,status:'complete',mode:'payment',
  payment_status:'paid',currency:'cad',amount_subtotal:offer.price_minor,amount_total:offer.price_minor,payment_intent:'pi_quickstart',
  metadata:offer.purchase.webhook_metadata,customer_details:{email:'buyer@example.invalid',name:'Quickstart Buyer'},
  custom_fields:[{key:'public_api',text:{value:'https://api.example.com/docs?token=never-store-this'}}]};
 const event={type:'checkout.session.completed',livemode:true,data:{object:session}};
 assert.equal(await applyPilotWebhook(client,event),true);
 assert.equal(statements.length,3);
 assert.match(statements[0].sql,/contact_consent,contact_consent_at,marketing_consent/);
 assert.match(statements[0].sql,/false,NULL,false,'quickstart'/);
 assert.equal(statements[0].args[1],'buyer@example.invalid');
 assert.equal(statements[0].args[2],'Quickstart Buyer');
 assert.match(statements[0].args[3],/https:\/\/api\.example\.com/);
 assert.ok(!statements[0].args[3].includes('never-store-this'));
 assert.match(statements[2].sql,/ON CONFLICT\(stripe_checkout_session_id\) DO NOTHING/);
 assert.equal(statements[2].args[3],19900);
 assert.equal(statements[2].args[4].startsWith('Paid Public API Quickstart.'),true);
 assert.equal(statements[2].args[5],session.id);
 assert.equal(statements[2].args[6],session.payment_intent);
});
test('Quickstart webhook rejects wrong link, test mode, unpaid, mismatched amount and missing buyer email',async()=>{
 const offer=commercialOffers().offers.find(x=>x.id==='public-api-quickstart');
 const session={id:'cs_live_quickstart',payment_link:offer.purchase.payment_link_id,livemode:true,status:'complete',mode:'payment',
  payment_status:'paid',currency:'cad',amount_subtotal:offer.price_minor,amount_total:offer.price_minor,payment_intent:'pi_quickstart',
  metadata:offer.purchase.webhook_metadata,customer_details:{email:'buyer@example.invalid',name:'Buyer'}};
 const event=(overrides={},live=true)=>({type:'checkout.session.completed',livemode:live,data:{object:{...session,...overrides}}});
 let writes=0;const client={query:async()=>{writes++;return {rows:[{id:'6b5d8234-ea0d-474b-a154-b587bcae591b'}],rowCount:1};}};
 assert.equal(await applyQuickstartWebhook(client,event({payment_link:'plink_wrong'})),false);
 assert.equal(await applyQuickstartWebhook(client,event({},false)),false);
 assert.equal(await applyQuickstartWebhook(client,event({payment_status:'unpaid'})),false);
 assert.equal(writes,0);
 await assert.rejects(()=>applyQuickstartWebhook(client,event({amount_total:19899})),/QUICKSTART_PAYMENT_MISMATCH/);
 await assert.rejects(()=>applyQuickstartWebhook(client,event({customer_details:{email:'',name:'Buyer'}})),/QUICKSTART_CUSTOMER_EMAIL_REQUIRED/);
 assert.equal(writes,0);
});
test('asynchronous payment failure never upgrades a paid order',async()=>{
 const id='6b5d8234-ea0d-474b-a154-b587bcae591b';
 const order={id,amount_cents:19900,currency:'cad',stripe_checkout_session_id:'cs_live_reference',status:'paid'};
 const changes=[];
 const c={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return {rows:[order],rowCount:1};changes.push(sql);return {rowCount:1};}};
 const e={type:'checkout.session.async_payment_failed',data:{object:{id:'cs_live_reference',mode:'payment',metadata:{foundry_pilot_order_id:id}}}};
 assert.equal(await applyPilotWebhook(c,e),true);assert.equal(changes.length,0);
});

test('customer-owned API docs link is safe, source-portable and only for public server slugs',()=>{
 const origin='https://mcp-foundry-web-production.up.railway.app';
 const a=generateDocsInstallLink(origin,'sample-api');
 assert.equal(a.href,origin+'/connect?server=sample-api');
 assert.match(a.html,/href="https:\/\/mcp-foundry-web-production.up.railway.app\/connect\?server=sample-api"/);
 assert.match(a.html,/>Use with AI<\/a>/);
 assert.ok(!a.html.includes('Bearer'),'never embed private credentials');
 assert.ok(!a.html.includes('YOUR_FOUNDRY_API_KEY'),'never embed placeholders that suggest published credentials');
 for(const slug of ['','a','Admin','foo?x=" onmouseover="1','../../../api/auth','api%2Fkey']){
   assert.throws(()=>generateDocsInstallLink(origin,slug),undefined,'invalid slug: '+slug);
 }
 assert.throws(()=>generateDocsInstallLink(origin,'sample-api',{privateServer:true}),/PRIVATE_SERVER_HAS_NO_PUBLIC_DOCS_EMBED/);
 for(const bad of ['http://example.com','https://user:secret@example.com','https://example.com/path','https://example.com/?secret=key']){
   assert.throws(()=>generateDocsInstallLink(bad,'sample-api'));
 }
});


test('hosted assessment reconciliation admits only exact paid live payment links',async()=>{
 const statements=[];const lead='6b5d8234-ea0d-474b-a154-b587bcae591b';
 const client={query:async(sql,args)=>{statements.push({sql,args});return {rows:sql.startsWith('SELECT id FROM pilot_leads')?[{id:lead}]:[],rowCount:1};}};
 const session={id:'cs_live_fixture',payment_link:'plink_1UipbzJ03eJkL57JtBvlgetv',livemode:true,mode:'payment',payment_status:'paid',currency:'usd',amount_total:49000,amount_subtotal:49000,payment_intent:'pi_fixture',metadata:{product:'mcp-foundry',offer:'shopify-auth-assessment'},customer_details:{email:'buyer@example.invalid',name:'Fixture'},custom_fields:[{key:'appurl',text:{value:'https://example.invalid'}}]};
 const event=s=>({type:'checkout.session.completed',livemode:true,data:{object:s}});
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,payment_link:'plink_other'})),false);
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,payment_status:'unpaid'})),false);
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,livemode:false})),false);
 await assert.rejects(()=>applyHostedAssessmentWebhook(client,event({...session,amount_total:49001})),/PAYMENT_MISMATCH/);
 assert.equal(statements.length,0);
 assert.equal(await applyHostedAssessmentWebhook(client,event(session)),true);
 assert.ok(statements[0].sql.includes('ON CONFLICT(email) DO NOTHING'));
 assert.ok(statements[2].sql.includes('ON CONFLICT(stripe_checkout_session_id) DO NOTHING'));
 assert.equal(statements[2].args[3],49000);assert.equal(statements[2].args[5],session.id);assert.equal(statements[2].args[7],'usd');
 statements.length=0;
 const canadian={...session,payment_link:'plink_1UipkkJ03eJkL57JfqBLOKmt',currency:'cad',amount_total:69000,amount_subtotal:69000};
 await assert.rejects(()=>applyHostedAssessmentWebhook(client,event({...canadian,currency:'usd'})),/PAYMENT_MISMATCH/);
 assert.equal(await applyHostedAssessmentWebhook(client,event(canadian)),true);
 assert.equal(statements[2].args[3],69000);assert.equal(statements[2].args[7],'cad');
});
test('new USD 299 assessment reconciles exact paid live payment links',async()=>{
 const statements=[];const lead='6b5d8234-ea0d-474b-a154-b587bcae591b';
 const client={query:async(sql,args)=>{statements.push({sql,args});return {rows:sql.startsWith('SELECT id FROM pilot_leads')?[{id:lead}]:[],rowCount:1};}};
 const session={id:'cs_live_fixture',payment_link:'plink_1UjtSDJ03eJkL57JTh6wNCNT',livemode:true,mode:'payment',payment_status:'paid',currency:'usd',amount_total:29900,amount_subtotal:29900,payment_intent:'pi_fixture',metadata:{product:'mcp-foundry',offer:'shopify-auth-assessment',offer_version:'2'},customer_details:{email:'buyer@example.invalid',name:'Fixture'},custom_fields:[{key:'appurl',text:{value:'https://example.invalid'}}]};
 const event=s=>({type:'checkout.session.completed',livemode:true,data:{object:s}});
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,payment_link:'plink_other'})),false);
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,payment_status:'unpaid'})),false);
 assert.equal(await applyHostedAssessmentWebhook(client,event({...session,livemode:false})),false);
 await assert.rejects(()=>applyHostedAssessmentWebhook(client,event({...session,amount_total:49001})),/PAYMENT_MISMATCH/);
 assert.equal(statements.length,0);
 assert.equal(await applyHostedAssessmentWebhook(client,event(session)),true);
 assert.ok(statements[0].sql.includes('ON CONFLICT(email) DO NOTHING'));
 assert.ok(statements[2].sql.includes('ON CONFLICT(stripe_checkout_session_id) DO NOTHING'));
 assert.equal(statements[2].args[3],29900);assert.equal(statements[2].args[5],session.id);assert.equal(statements[2].args[7],'usd');
 statements.length=0;
 const canadian={...session,payment_link:'plink_1UipkkJ03eJkL57JfqBLOKmt',currency:'cad',amount_total:69000,amount_subtotal:69000};
 await assert.rejects(()=>applyHostedAssessmentWebhook(client,event({...canadian,currency:'usd'})),/PAYMENT_MISMATCH/);
 assert.equal(await applyHostedAssessmentWebhook(client,event(canadian)),true);
 assert.equal(statements[2].args[3],69000);assert.equal(statements[2].args[7],'cad');
});

test('scoped checkout reuses open sessions, safely replaces expired sessions, and prevents a second payment',async()=>{
 const order={id:'6b5d8234-ea0d-474b-a154-b587bcae591b',amount_cents:149000,currency:'usd',status:'checkout_pending',stripe_checkout_session_id:'cs_live_existing',email:'buyer@example.invalid',description:'Authorized scoped migration',offer_type:'custom'};
 const fixture=(overrides={})=>({id:'cs_live_existing',mode:'payment',currency:'usd',amount_total:149000,metadata:{foundry_pilot_order_id:order.id},status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/example',...overrides});
 let existing=fixture(),created=[];
 const stripe={checkout:{sessions:{retrieve:async(id)=>{assert.equal(id,order.stripe_checkout_session_id);return existing;},create:async(params,opts)=>{created.push({params,opts});return fixture({id:'cs_live_replacement'});}}}};
 const run=(o=order)=>resolvePilotCheckout(stripe,o,'https://mcp.noetfield.com','example-token');
 assert.equal((await run()).id,'cs_live_existing');assert.equal(created.length,0);
 existing=fixture({status:'complete',payment_status:'paid',url:null});
 await assert.rejects(()=>run(),/PAYMENT_CONFIRMATION_PENDING/);assert.equal(created.length,0);
 existing=fixture({status:'complete',payment_status:'unpaid',url:null});
 await assert.rejects(()=>run(),/PAYMENT_CONFIRMATION_PENDING/);assert.equal(created.length,0);
 existing=fixture({status:'expired',url:null});
 assert.equal((await run()).id,'cs_live_replacement');
 assert.equal(created[0].params.line_items[0].price_data.unit_amount,149000);
 assert.equal(created[0].params.line_items[0].price_data.currency,'usd');
 assert.match(created[0].opts.idempotencyKey,/-after-[a-f0-9]{32}$/);
 await run();assert.equal(created[1].opts.idempotencyKey,created[0].opts.idempotencyKey);
 existing=fixture({amount_total:1});await assert.rejects(()=>run(),/CHECKOUT_SESSION_MISMATCH/);
 await assert.rejects(()=>run({...order,status:'paid'}),/ORDER_NOT_PAYABLE/);
 await run({...order,stripe_checkout_session_id:null,status:'offered'});
 assert.equal(created.at(-1).opts.idempotencyKey,'foundry-pilot-'+order.id+'-v1');
 assert.equal(created.length,3);
});

import {validateOrderStartDate} from '../src/order-acceptance.mjs';
test('delivery scheduling accepts real future calendar dates and rejects impossible or past dates',()=>{
 const now=new Date('2026-12-04T00:00:00Z');
 assert.equal(validateOrderStartDate('2026-12-04',now),'2026-12-04');
 assert.equal(validateOrderStartDate('2028-02-29',now),'2028-02-29');
 for(const v of ['2026-02-30','2027-02-29','2027-13-01','2027-01-01T12:00:00Z',null,123])assert.throws(()=>validateOrderStartDate(v,now),/VALID_START_DATE_REQUIRED/);
 assert.throws(()=>validateOrderStartDate('2026-12-03',now),/START_DATE_IN_PAST/);
});

test('signed live charge refund events record cumulative partial and full amounts without arithmetic double counting',async()=>{
 const calls=[];const client={query:async(sql,args)=>{calls.push({sql,args});return {rowCount:1}}};
 const charge={livemode:true,payment_intent:'pi_reference',currency:'usd',amount:49000,amount_refunded:10000,refunded:false};
 const event=(x={},live=true)=>({type:'charge.refunded',livemode:live,data:{object:{...charge,...x}}});
 assert.equal(await applyPilotWebhook(client,event()),true);
 assert.match(calls[0].sql,/GREATEST\(COALESCE\(refunded_cents,0\),\$2\)/);
 assert.deepEqual(calls[0].args,['pi_reference',10000,'usd',49000]);
 await applyPilotWebhook(client,event({amount_refunded:49000,refunded:true}));
 assert.equal(calls[1].args[1],49000);assert.match(calls[1].sql,/CASE WHEN \$2=amount_cents THEN 'refunded'/);
 assert.equal(await applyPilotWebhook(client,event({amount_refunded:49001})),false);
 assert.equal(await applyPilotWebhook(client,event({},false)),false);
 assert.equal(calls.length,2);
});
