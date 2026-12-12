import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {commercialOffers,recommendOffer,commercialDiscoveryText,COMMERCE_PROBLEMS} from '../src/agent-commerce.mjs';
const input={public_https:true,requires_auth:false,requires_write:false,get_tools:3,api_count:1};
test('fixed Quickstart uses existing published native checkout and price',()=>{
 const result=recommendOffer(input);
 assert.equal(result.route,'public-api-quickstart');
 assert.equal(result.offer.price_minor,19900);
 assert.equal(result.payment_collected,false);
 assert.equal(result.offer.purchase.payment_link_id,'plink_1Ud36QJ03eJkL57J0AE4NTHo');
 assert.deepEqual(result.offer.purchase.webhook_metadata,{merchant:'Noetfield Systems Inc',product:'mcp-foundry',offer:'public-get-quickstart',offer_version:'1'});
 assert.match(result.next_url,/^https:\/\/buy\.stripe\.com\//);
 assert.ok(readFileSync(new URL('../public/solutions.html',import.meta.url),'utf8').includes(result.next_url));
});
test('four or five tools map to indicative scope, not an automatic purchase',()=>{
 const result=recommendOffer({...input,get_tools:4});
 assert.equal(result.route,'api-agent-launch');assert.equal(result.offer.price_type,'indicative_scoped_quote');
 assert.equal(result.offer.purchase.kind,'request_scope');
});
test('unsupported scope maps to enquiry without blocking existing checkout',()=>{
 for(const x of [{requires_auth:true},{requires_write:true},{public_https:false},{api_count:2},{get_tools:6}])assert.equal(recommendOffer({...input,...x}).route,'scope_review');
});
test('self-service choice remains available and no payment is inferred',()=>{
 assert.equal(recommendOffer({...input,prefer_self_serve:true}).route,'self-serve');
 assert.equal(commercialOffers().payment_collected,false);
});
test('invalid scope does not produce a purchase recommendation',()=>{
 for(const x of [{get_tools:0},{get_tools:1.5},{api_count:0},{requires_auth:'false'}])assert.throws(()=>recommendOffer({...input,...x}),/INVALID_SCOPE/);
});
test('actual native HTTP and MCP surfaces register both functions',()=>{
 const m=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');
 const h=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.match(m,/(?:registerTool|registerTrackedTool)\('get_commercial_offers'/);
 assert.match(m,/(?:registerTool|registerTrackedTool)\('recommend_commercial_offer'/);
 assert.ok(h.includes("app.get('/api/agent-commerce'"));
 assert.ok(h.includes("app.post('/api/agent-commerce/recommend'"));
});

test('commerce recommendation resolves published checkout and written-scope choices without implying payment',()=>{
 for(const [problem,id] of Object.entries(COMMERCE_PROBLEMS)){
  const offer=commercialOffers().commerce_offers.find(o=>o.id===id);
  for(const currency of ['USD','CAD']){
   const result=recommendOffer({commerce_problem:problem,currency});
   assert.equal(result.route,id);assert.equal(result.payment_collected,false);assert.equal(result.booking_confirmed,false);
   if(offer.currency_options){
    const option=offer.currency_options.find(o=>o.currency===currency);
    assert.equal(result.selected_currency,currency);assert.equal(result.price_minor,option.price_minor);assert.equal(result.next_url,option.purchase.url);assert.equal(result.requires_written_quote,option.purchase.kind==='request_scope');
   }else{assert.equal(result.selected_currency,null);assert.equal(result.price_minor,null);assert.equal(result.requires_written_quote,true);assert.equal(result.next_url,offer.purchase.url);}
  }
 }
 for(const input of [{commerce_problem:'unknown'},{commerce_problem:'shopify_token_review',currency:'EUR'},{commerce_problem:'__proto__'}])assert.throws(()=>recommendOffer(input),/INVALID_SCOPE/);
});
test('public discovery text and human commerce structured data agree with native offer prices',()=>{
 const html=readFileSync(new URL('../public/commerce.html',import.meta.url),'utf8');
 const json=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
 const discovery=commercialDiscoveryText();
 for(const offer of commercialOffers().commerce_offers.filter(o=>o.currency_options)){
  const service=json.mainEntity.itemListElement.find(o=>o.name===offer.name);assert.ok(service);
  for(const option of offer.currency_options){
   const structured=service.offers.find(x=>x.priceCurrency===option.currency);
   assert.equal(structured.price,option.price_minor/100);assert.equal(structured.url,option.purchase.url);
   assert.ok(html.includes('href="'+option.purchase.url.replaceAll('&','&amp;')+'"'));assert.ok(discovery.includes(option.purchase.url));
  }
 }
 assert.ok(html.includes('id="commerce-offers"'));assert.ok(html.includes('href="/connect"'));
 const server=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.ok(server.includes("app.get('/llms.txt'"));
});

test('Shopify USD diagnostic never advertises the legacy USD 490 checkout',()=>{
 const result=recommendOffer({commerce_problem:'shopify_token_review',currency:'USD'});
 assert.equal(result.price_minor,29900);assert.equal(result.purchase_kind,'buyer_completed_hosted_checkout');assert.equal(result.requires_written_quote,false);
 assert.equal(result.payment_collected,false);
 assert.equal(result.next_url,'https://buy.stripe.com/9B63cwcTu6XObKG7iY1Nu0t');
 const html=readFileSync(new URL('../public/commerce.html',import.meta.url),'utf8');
 assert.ok(!html.includes('https://buy.stripe.com/28E9AU6v6ci84ie7iY1Nu0k'));
 for(const [problem,amount] of [['shopify_token_migration',149500],['shopify_production_migration',299500],['shopify_multi_app_migration',750000]]){const r=recommendOffer({commerce_problem:problem,currency:'USD'});assert.equal(r.offer.price_from_minor,amount);assert.equal(r.purchase_kind,'request_scope');}
});


test('commercial service categories reuse existing offers and public routes',()=>{
 const catalog=commercialOffers();
 const ids=new Set([...catalog.offers,...catalog.commerce_offers].map(o=>o.id));
 assert.deepEqual(catalog.service_categories.map(x=>x.id),['readiness-audit','fix-and-ship']);
 const html=readFileSync(new URL('../public/solutions.html',import.meta.url),'utf8');
 for(const category of catalog.service_categories){
  assert.ok(category.offer_ids.length>0);
  for(const id of category.offer_ids)assert.ok(ids.has(id),id);
  assert.match(category.scope_url,/^https:\/\/mcp\.noetfield\.com\//);
  assert.ok(commercialDiscoveryText().includes(category.name));
 }
 assert.ok(html.includes('id="service-paths"'));
 assert.ok(html.includes('READINESS AUDIT'));
 assert.ok(html.includes('FIX &amp; SHIP'));
 assert.equal(catalog.payment_collected,false);
});
