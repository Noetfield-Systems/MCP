import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import {createCommerceReader,commerceRequestPlan,validCommercePlan,commerceReadToolCatalog} from '../src/commerce-connectors.mjs';
import {commerceProviderCatalog} from '../src/commerce-catalog.mjs';
const principal={id:'12345678-1234-4234-8234-123456789abc',scopes:['commerce:read','builder:read']};
const connection_id='22345678-1234-4234-8234-123456789abc',proofRef='32345678-1234-4234-8234-123456789abc',now=()=>Date.parse('2026-12-27T02:00:00Z');
const fakeToken='fixture|'+('x'.repeat(32));
const shopArgs={connection_id,resource_id:'fixture-shop.myshopify.com'};
const sellerArgs={connection_id,resource_id:'SELLER123',sku:'SKU-01',marketplace_id:'A2EUQ1WTGCTBG2'};
const metaArgs={connection_id,resource_id:'123456789'};
const catalogData={data:{shop:{myshopifyDomain:shopArgs.resource_id},products:{nodes:[{id:'gid://shopify/Product/123',title:'Sample',status:'ACTIVE',updatedAt:'2026-12-26T00:00:00Z',cost:'excluded'}]}}};
const inventoryData={data:{shop:{myshopifyDomain:shopArgs.resource_id},inventoryItems:{nodes:[{id:'gid://shopify/InventoryItem/123',sku:'SKU01',tracked:true,unitCost:'excluded'}]}}};
const listingData={sku:sellerArgs.sku,summaries:[{marketplaceId:sellerArgs.marketplace_id,asin:'B012345678',productType:'TEST',itemName:'Fixture',status:['BUYABLE'],other:'excluded'}]};
const adData={data:[{account_id:metaArgs.resource_id,spend:'10.00',impressions:'300',clicks:'20',date_start:'2026-12-20',date_stop:'2026-12-26'}],paging:{next:'not forwarded'}};
const pageData={data:[{id:metaArgs.resource_id+'/insights/page_media_view/day',name:'page_media_view',period:'day',values:[{value:12,end_time:'2026-12-26T07:00:00Z'}]}]};
const merchantArgs={connection_id,resource_id:'123456789'};
const ebayArgs={connection_id,resource_id:'fixture-seller',sku:'SKU-01'};
const ebayScope='https://api.ebay.com/oauth/api_scope/sell.inventory.readonly';
const ebayData={sku:'SKU-01',locale:'en_US',condition:'NEW',product:{title:'Fixture item',brand:'FixtureBrand',description:'excluded',imageUrls:['https://excluded.example/x.jpg']},availability:{shipToLocationAvailability:{quantity:3}},packageWeightAndSize:{weight:{value:1}},groupIds:['excluded']};
const merchantData={products:[{name:'accounts/123456789/products/en~US~SKU-01',offerId:'SKU-01',contentLanguage:'en',feedLabel:'US',archived:false,productAttributes:{title:'Fixture',description:'excluded',link:'https://excluded.example/'},productStatus:{lastUpdateDate:'2026-12-26T00:00:00Z',itemLevelIssues:[{code:'FIXTURE',description:'excluded'}]}}],nextPageToken:'private-page-token'};
const map={ebay_inventory_item:[ebayArgs,'ebay',[ebayScope],ebayData],google_merchant_products:[merchantArgs,'google_merchant',['https://www.googleapis.com/auth/content'],merchantData],shopify_catalog:[shopArgs,'shopify',['read_products'],catalogData],shopify_inventory:[shopArgs,'shopify',['read_inventory'],inventoryData],amazon_listing:[sellerArgs,'amazon_sp',['product_listing'],listingData],meta_ad_insights:[metaArgs,'meta_ads',['ads_read'],adData],meta_page_insights:[metaArgs,'meta_pages',['read_insights','pages_read_engagement','pages_show_list'],pageData]};
function fixture(op,{grantPatch={},data,principalOverride=principal,consumer}={}){
 const [args,provider,permissions,defaultData]=map[op],g={ownerId:principal.id,connectionId:connection_id,provider,resourceId:args.resource_id,permissions,proofRef,revoked:false,consentVerified:true,resourceVerified:true,expiresAt:now()+60000,accessToken:fakeToken,...(provider==='amazon_sp'?{marketplaceId:args.marketplace_id,region:'na'}:{}),...(provider==='ebay'?{operation:'ebay_inventory_item',sellerId:args.resource_id,sellerIdentityVerified:true,sku:args.sku,grantId:'42345678-1234-4234-8234-123456789abc',issuedAt:now()-1000}:{}),...grantPatch};
 const calls=[],consumed=new Set();
 const consume=consumer??(async b=>{assert.equal(b.credentialDigest,createHash('sha256').update(fakeToken).digest('hex'));assert.ok(!JSON.stringify(b).includes(fakeToken));if(consumed.has(b.grantId))return null;consumed.add(b.grantId);return {...b,status:'consumed',consumptionRef:'52345678-1234-4234-8234-123456789abc',consumedAt:now()}});
 const reader=createCommerceReader({now,consumeReadGrant:consume,resolveReadGrant:async x=>{assert.equal(x.ownerId,principal.id);assert.equal(x.operation,op);if(op==='ebay_inventory_item'){assert.equal(x.sellerId,ebayArgs.resource_id);assert.equal(x.sku,ebayArgs.sku)}return g},request:async p=>{calls.push(p);assert.equal(validCommercePlan(p),true);return data??defaultData}});
 return {reader,calls,args,g,run:()=>reader.read(principalOverride,op,args)};
}
test('Shopify fixed GraphQL query POST is read-only and shop-bound',async()=>{
 for(const op of ['shopify_catalog','shopify_inventory']){
 const f=fixture(op);let r=await f.run();assert.equal(f.calls[0].url,'https://'+shopArgs.resource_id+'/admin/api/2026-10/graphql.json');assert.equal(f.calls[0].method,'POST');assert.equal(f.calls[0].headers['X-Shopify-Access-Token'],fakeToken);
 assert.match(JSON.parse(f.calls[0].body).query,/^query /);assert.ok(!JSON.parse(f.calls[0].body).query.includes('mutation'));assert.equal(r.result.length,1);assert.equal(r.evidence.independent_outcome_verified,false);assert.ok(!JSON.stringify(r).includes(fakeToken));
 }
});
test('SP-API selected seller/marketplace/SKU and LWA headers only',async()=>{
 const f=fixture('amazon_listing');let r=await f.run();
 assert.equal(f.calls[0].url,'https://sellingpartnerapi-na.amazon.com/listings/2021-08-01/items/SELLER123/SKU-01?marketplaceIds=A2EUQ1WTGCTBG2&includedData=summaries');
 assert.equal(f.calls[0].headers['x-amz-access-token'],fakeToken);assert.equal(f.calls[0].headers['x-amz-date'],'20261227T020000Z');assert.equal(f.calls[0].method,'GET');assert.equal(r.result.summaries[0].asin,'B012345678');
});
test('Meta Ads/Page aggregate reads use selected ID and no paging/token propagation',async()=>{
 for(const op of ['meta_ad_insights','meta_page_insights']){
 const f=fixture(op);let r=await f.run();assert.match(f.calls[0].url,/^https:\/\/graph.facebook.com\/v27\.0\//);assert.equal(f.calls[0].method,'GET');assert.equal(f.calls[0].headers.Authorization,'Bearer '+fakeToken);assert.ok(!JSON.stringify(r).includes('paging'));assert.ok(!JSON.stringify(r).includes(fakeToken));assert.equal(r.writes_enabled,false);
 }
});
test('missing scope, owner/resource/provider mismatch, expiry/revocation/unknown or write grant denied before transport',async()=>{
 for(const grantPatch of [{ownerId:'other'},{connectionId:proofRef},{resourceId:'other.myshopify.com'},{provider:'meta_ads'},{consentVerified:false},{resourceVerified:false},{revoked:true},{expiresAt:now()},{expiresAt:now()+3600001},{permissions:['write_products']},{permissions:['read_products','write_products']}]){const f=fixture('shopify_catalog',{grantPatch});await assert.rejects(f.run,/COMMERCE_READ_DENIED/);assert.equal(f.calls.length,0)}
 for(const p of [{...principal,scopes:null},{...principal,scopes:['builder:read']},{...principal,scopes:['commerce:read']}]){const f=fixture('shopify_catalog',{principalOverride:p});await assert.rejects(f.run);assert.equal(f.calls.length,0)}
 for(const patch of [{marketplaceId:'WRONG'},{region:'other'}]){const f=fixture('amazon_listing',{grantPatch:patch});await assert.rejects(f.run);assert.equal(f.calls.length,0)}
});
test('untrusted provider responses and cross-resource payloads fail closed',async()=>{
 for(const [op,data] of [['shopify_catalog',{...catalogData,data:{...catalogData.data,shop:{myshopifyDomain:'other.myshopify.com'}}}],['shopify_catalog',{errors:[{message:fakeToken}]}],['amazon_listing',{...listingData,summaries:[{...listingData.summaries[0],marketplaceId:'OTHER'}]}],['meta_ad_insights',{data:[{...adData.data[0],account_id:'999999999'}]}],['meta_page_insights',{data:[{...pageData.data[0],id:'999999999/insights/page_media_view/day'}]}]]){
 const f=fixture(op,{data});await assert.rejects(f.run,e=>e.message==='COMMERCE_READ_DENIED'&&!e.message.includes(fakeToken));
 }
});
test('arbitrary URL/header, GraphQL mutation and cross-resource injection denied',async()=>{
 const f=fixture('shopify_catalog');await assert.rejects(()=>f.reader.read(principal,'shopify_catalog',{...shopArgs,url:'https://evil.test'}));assert.equal(f.calls.length,0);
 const plan=commerceRequestPlan('shopify_catalog',shopArgs,f.g,now());
 for(const p of [{...plan,url:'https://evil.test/admin/api/2026-10/graphql.json'},{...plan,body:JSON.stringify({query:'mutation { x }'})},{...plan,headers:{...plan.headers,'X-Arbitrary':'x'}},{...plan,method:'GET'}])assert.equal(validCommercePlan(p),false);
 const sp=fixture('amazon_listing');await assert.rejects(()=>sp.reader.read(principal,'amazon_listing',{...sellerArgs,sku:'../escape'}));assert.equal(sp.calls.length,0);
});
test('catalog distinguishes implemented source contracts from pending, no generic installer or connected claim',()=>{
 const catalog=commerceProviderCatalog(),tools=commerceReadToolCatalog();
 assert.equal(tools.length,7);assert.equal(new Set(catalog.map(x=>x.id)).size,catalog.length);
 for(const id of ['stripe','woocommerce','google_ads','tiktok_shop','quickbooks','hubspot','amazon_ads','meta_business']){const p=catalog.find(x=>x.id===id);assert.equal(p.coverage,'catalog_only');assert.equal(p.tools.length,0)}
 assert.ok(catalog.every(x=>x.live_verified===false&&x.writes_enabled===false&&x.installable_generic_starter===false));
 const source=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');assert.match(source,/commerceGrantBroker=null/);assert.match(source,/explicitScope\(principal,'commerce:read'\)/);assert.match(source,/receiptRequired:true/);assert.match(source,/commissioning_catalog:commerceProviderCatalog/);
});

test('Merchant API uses fixed selected-account read and projects only bounded metadata',async()=>{
 const f=fixture('google_merchant_products');const r=await f.run();assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0],{operation:'google_merchant_products',url:'https://merchantapi.googleapis.com/products/v1/accounts/123456789/products?pageSize=10',method:'GET',headers:{Authorization:'Bearer '+fakeToken}});assert.deepEqual(r.result,{products:[{offer_id:'SKU-01',title:'Fixture',content_language:'en',feed_label:'US',archived:false,last_updated:'2026-12-26T00:00:00Z',reported_issue_count:1}],has_more:true});assert.ok(!JSON.stringify(r).includes('excluded'));assert.ok(!JSON.stringify(r).includes('private-page-token'));assert.ok(!JSON.stringify(r).includes(fakeToken));assert.equal(r.evidence.independent_outcome_verified,false);assert.equal(r.writes_enabled,false);
 const empty=await fixture('google_merchant_products',{data:{}}).run();assert.deepEqual(empty.result,{products:[],has_more:false});
});
test('Merchant provider grants and resource selectors fail before transport',async()=>{
 for(const grantPatch of [{provider:'shopify'},{resourceId:'999999999'},{ownerId:'other'},{revoked:true},{expiresAt:now()},{permissions:['read_products']},{permissions:['https://www.googleapis.com/auth/content','https://www.googleapis.com/auth/drive']}]){const f=fixture('google_merchant_products',{grantPatch});await assert.rejects(f.run,/COMMERCE_READ_DENIED/);assert.equal(f.calls.length,0)}
 const f=fixture('google_merchant_products');for(const args of [{...merchantArgs,pageToken:'x'},{...merchantArgs,resource_id:'12345/other'},{...merchantArgs,url:'https://evil.test'}])await assert.rejects(()=>f.reader.read(principal,'google_merchant_products',args));assert.equal(f.calls.length,0);
});
test('Merchant rejects cross-account, oversized and malformed response and transport variants',async()=>{
 const row=merchantData.products[0];for(const data of [{products:[{...row,name:'accounts/999999999/products/en~US~SKU-01'}]},{products:Array(11).fill(row)},{products:null},{unknown:true},{products:[{...row,offerId:''}]},{products:[{...row,offerId:'WRONG'}]},{nextPageToken:1},{error:{message:fakeToken}}])await assert.rejects(fixture('google_merchant_products',{data}).run,/COMMERCE_READ_DENIED/);
 const f=fixture('google_merchant_products'),p=commerceRequestPlan('google_merchant_products',merchantArgs,f.g,now());for(const bad of [{...p,url:p.url+'&pageToken=arbitrary'},{...p,url:p.url.replace('/products?pageSize','/productInputs?pageSize')},{...p,url:p.url.replace('merchantapi.googleapis.com','evil.test')},{...p,method:'POST'},{...p,body:'{}'},{...p,headers:{...p.headers,'X-Arbitrary':'x'}}])assert.equal(validCommercePlan(bad),false);
 const c=commerceProviderCatalog().find(x=>x.id==='google_merchant');assert.equal(c.coverage,'source_read_contract');assert.equal(c.tools.length,1);assert.equal(c.status,'credential_uncommissioned');assert.equal(c.live_verified,false);
});

test('eBay fixed selected-SKU GET yields minimal metadata only',async()=>{
 const f=fixture('ebay_inventory_item');const r=await f.run();
 assert.deepEqual(f.calls[0],{operation:'ebay_inventory_item',url:'https://api.ebay.com/sell/inventory/v1/inventory_item/SKU-01',method:'GET',headers:{Authorization:'Bearer '+fakeToken}});
 assert.deepEqual(r.result,{sku:'SKU-01',title:'Fixture item',brand:'FixtureBrand',condition:'NEW',locale:'en_US',quantity:3});
 assert.ok(!JSON.stringify(r).includes('excluded'));assert.ok(!JSON.stringify(r).includes(fakeToken));
 assert.equal(r.provider,'ebay');assert.equal(r.writes_enabled,false);assert.equal(r.evidence.independent_outcome_verified,false);
 const c=commerceProviderCatalog().find(x=>x.id==='ebay');assert.equal(c.coverage,'source_read_contract');assert.equal(c.tools.length,1);assert.equal(c.tools[0].name,'ebay_inventory_item');assert.deepEqual(c.tools[0].required_permissions,[ebayScope]);assert.equal(c.status,'credential_uncommissioned');assert.equal(c.live_verified,false);assert.equal(c.writes_enabled,false);
});
test('eBay forged/foreign/expired/revoked/overbroad/wrong-SKU grants denied before transport; replay denied',async()=>{
 for(const grantPatch of [{ownerId:'other'},{connectionId:proofRef},{provider:'shopify'},{resourceId:'other-seller'},{sellerId:'other-seller'},{sellerIdentityVerified:false},{sellerIdentityVerified:undefined},{sku:'OTHER-SKU'},{operation:'ebay_inventory_items'},{consentVerified:false},{resourceVerified:false},{revoked:true},{proofRef:'not-a-uuid'},{expiresAt:now()},{expiresAt:now()+3600001},{issuedAt:now()-3600001},{issuedAt:now()-3599999,expiresAt:now()+60000},{issuedAt:now()+1000},{grantId:'not-a-uuid'},{permissions:['https://api.ebay.com/oauth/api_scope/sell.inventory']},{permissions:[ebayScope,'https://api.ebay.com/oauth/api_scope/sell.inventory']},{permissions:[]}]){const f=fixture('ebay_inventory_item',{grantPatch});await assert.rejects(f.run,/COMMERCE_READ_DENIED/);assert.equal(f.calls.length,0)}
 for(const p of [{...principal,scopes:['builder:read']},{...principal,scopes:['commerce:read']}]){const f=fixture('ebay_inventory_item',{principalOverride:p});await assert.rejects(f.run);assert.equal(f.calls.length,0)}
 const f=fixture('ebay_inventory_item');for(const args of [{...ebayArgs,sku:'../escape'},{...ebayArgs,sku:'x'.repeat(51)},{...ebayArgs,resource_id:'bad seller!'},{...ebayArgs,url:'https://evil.test'},{...ebayArgs,limit:'200'},{connection_id,resource_id:ebayArgs.resource_id}])await assert.rejects(()=>f.reader.read(principal,'ebay_inventory_item',args));assert.equal(f.calls.length,0);
 const replay=fixture('ebay_inventory_item');await replay.run();await assert.rejects(replay.run,/COMMERCE_READ_DENIED/);assert.equal(replay.calls.length,1);
});
test('eBay cross-SKU/malformed responses and transport variants fail closed',async()=>{
 for(const data of [{...ebayData,sku:'OTHER-SKU'},{errors:[{message:fakeToken}]},{...ebayData,availability:{shipToLocationAvailability:{quantity:-1}}},{...ebayData,availability:{shipToLocationAvailability:{quantity:1.5}}},{...ebayData,condition:'new!'},{...ebayData,locale:'en-US'}])await assert.rejects(fixture('ebay_inventory_item',{data}).run,e=>e.message==='COMMERCE_READ_DENIED'&&!e.message.includes(fakeToken));
 const f=fixture('ebay_inventory_item'),plan=commerceRequestPlan('ebay_inventory_item',ebayArgs,f.g,now());
 for(const bad of [{...plan,url:'https://api.ebay.com/sell/inventory/v1/inventory_item'},{...plan,url:plan.url+'?limit=200'},{...plan,url:plan.url.replace('api.ebay.com','api.sandbox.ebay.com')},{...plan,url:plan.url.replace('api.ebay.com','evil.test')},{...plan,method:'PUT'},{...plan,method:'DELETE'},{...plan,body:'{}'},{...plan,headers:{...plan.headers,'X-Arbitrary':'x'}}])assert.equal(validCommercePlan(bad),false);
 const source=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');assert.match(source,/ebay_inventory_item/);assert.match(source,/commerceReadToolCatalog\(\)\.map/);
 const skill=readFileSync(new URL('../distribution/chatgpt/package/skills/foundry-operations/SKILL.md',import.meta.url),'utf8');assert.match(skill,/ebay_inventory_item/);assert.match(skill,/COMMERCE_READ_DENIED/);assert.match(skill,/credential_uncommissioned/);
});

test('eBay no atomic broker consumption means no provider transport; malformed or ambiguous consumption denies',async()=>{
 const f=fixture('ebay_inventory_item');let requests=0,resolves=0;
 const bare=createCommerceReader({now,resolveReadGrant:async()=>{resolves++;return f.g},request:async()=>{requests++;return ebayData}});
 await assert.rejects(()=>bare.read(principal,'ebay_inventory_item',ebayArgs),/COMMERCE_READ_DENIED/);assert.equal(requests,0);assert.equal(resolves,0);
 for(const consumer of [async()=>true,async()=>{throw Error('private details')},async b=>({...b,status:'consumed',consumptionRef:'52345678-1234-4234-8234-123456789abc',consumedAt:now(),sku:'foreign'}),async b=>({...b,status:'consumed',consumptionRef:'52345678-1234-4234-8234-123456789abc',consumedAt:now()+1}),async b=>({...b,status:'consumed',consumptionRef:'52345678-1234-4234-8234-123456789abc',consumedAt:now(),credentialDigest:'f'.repeat(64)})]){
   const x=fixture('ebay_inventory_item',{consumer});await assert.rejects(x.run,e=>e.message==='COMMERCE_READ_DENIED');assert.equal(x.calls.length,0);
 }
});
test('eBay exact atomic broker fixture denies concurrent cross-reader replay and restart replay; revoked grant loses consumption race',async()=>{
 const path=mkdtempSync(join(tmpdir(),'foundry-ebay-claim-')),file=join(path,'claims.sqlite');let db;
 const f=fixture('ebay_inventory_item');const binding={ownerId:f.g.ownerId,connectionId:f.g.connectionId,provider:f.g.provider,resourceId:f.g.resourceId,operation:f.g.operation,sellerId:f.g.sellerId,sku:f.g.sku,grantId:f.g.grantId,proofRef:f.g.proofRef,issuedAt:f.g.issuedAt,expiresAt:f.g.expiresAt,credentialDigest:createHash('sha256').update(f.g.accessToken).digest('hex')};
 let requests=0;
 const consumer=async b=>{assert.ok(!JSON.stringify(b).includes(fakeToken));const row=db.prepare('UPDATE grants SET consumed=1 WHERE id=? AND binding=? AND consumed=0 AND revoked=0 AND expires>? RETURNING id').get(b.grantId,JSON.stringify(b),now());return row?{...b,status:'consumed',consumptionRef:'52345678-1234-4234-8234-123456789abc',consumedAt:now()}:null};
 const reader=()=>createCommerceReader({now,resolveReadGrant:async()=>f.g,consumeReadGrant:consumer,request:async()=>{requests++;return ebayData}});
 try{
  db=new DatabaseSync(file);db.exec('CREATE TABLE grants(id TEXT PRIMARY KEY,binding TEXT NOT NULL,expires INTEGER NOT NULL,consumed INTEGER NOT NULL DEFAULT 0,revoked INTEGER NOT NULL DEFAULT 0)');
  db.prepare('INSERT INTO grants(id,binding,expires) VALUES(?,?,?)').run(binding.grantId,JSON.stringify(binding),binding.expiresAt);
  const settled=await Promise.allSettled([reader().read(principal,'ebay_inventory_item',ebayArgs),reader().read(principal,'ebay_inventory_item',ebayArgs)]);assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);assert.equal(requests,1);
  db.close();db=new DatabaseSync(file);await assert.rejects(()=>reader().read(principal,'ebay_inventory_item',ebayArgs),/COMMERCE_READ_DENIED/);assert.equal(requests,1);
  db.prepare('UPDATE grants SET consumed=0,revoked=1 WHERE id=?').run(binding.grantId);
  await assert.rejects(()=>reader().read(principal,'ebay_inventory_item',ebayArgs),/COMMERCE_READ_DENIED/);assert.equal(requests,1);
 }finally{db?.close();rmSync(path,{recursive:true,force:true})}
});
