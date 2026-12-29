// Commerce provider reads: no provider linking, secret persistence, token mint,
// arbitrary URL/query, account enumeration, write/advertising action or PII read.
// Only a trusted owner-bound existing broker may resolve a short-lived grant.
import {createHash} from 'node:crypto';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numeric=/^[1-9][0-9]{4,29}$/;
const merchantAccount=/^[1-9][0-9]{0,19}$/;
const amazonId=/^[A-Z0-9]{5,30}$/;
const shop=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;
const sku=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const tokenShape=x=>typeof x==='string'&&/^[\x21-\x7e]{16,2048}$/.test(x);
const text=(x,n)=>typeof x==='string'?x.slice(0,n):null;
const amount=x=>typeof x==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(x)&&x.length<=40?x:typeof x==='number'&&Number.isFinite(x)&&x>=0?String(x):null;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k.sort().join(',');
const denied=()=>Error('COMMERCE_READ_DENIED');
const regions=Object.freeze({na:'sellingpartnerapi-na.amazon.com',eu:'sellingpartnerapi-eu.amazon.com',fe:'sellingpartnerapi-fe.amazon.com'});
export const SHOPIFY_GRAPH_VERSION='2026-10';
export const META_GRAPH_VERSION='v27.0';
const shopQueries=Object.freeze({
 shopify_catalog:'query FoundryCatalog { shop { myshopifyDomain } products(first:10) { nodes { id title status updatedAt } } }',
 shopify_inventory:'query FoundryInventory { shop { myshopifyDomain } inventoryItems(first:10) { nodes { id sku tracked } } }'
});
const merchantPermission='https://www.googleapis.com/auth/content';
const ebayPermission='https://api.ebay.com/oauth/api_scope/sell.inventory.readonly';
const ebaySeller=/^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/;
const ebaySku=/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;
const metrics=Object.freeze(['page_media_view','page_total_media_view_unique']);
const defs=Object.freeze({
 shopify_catalog:{provider:'shopify',permissions:['read_products'],keys:[],description:'Read up to ten product metadata records of the selected installed shop'},
 shopify_inventory:{provider:'shopify',permissions:['read_inventory'],keys:[],description:'Read up to ten inventory item SKUs and tracking metadata, not costs or customer data'},
 amazon_listing:{provider:'amazon_sp',permissions:['product_listing'],keys:['sku','marketplace_id'],description:'Read one selected seller SKU summary in one approved marketplace'},
 meta_ad_insights:{provider:'meta_ads',permissions:['ads_read'],keys:[],description:'Read selected ad-account aggregate spend, clicks and impressions for last seven days'},
 ebay_inventory_item:{provider:'ebay',permissions:[ebayPermission],keys:['sku'],description:'Read one selected seller inventory item by exact SKU (eBay Sell Inventory getInventoryItem); no account-wide list, offers, orders or writes'},
 google_merchant_products:{provider:'google_merchant',permissions:[merchantPermission],keys:[],description:'Read at most ten processed catalog products and bounded status metadata from one authorized Merchant Center account; no feed edits or ads'},
 meta_page_insights:{provider:'meta_pages',permissions:['read_insights','pages_read_engagement','pages_show_list'],keys:[],description:'Read selected Page aggregate daily media views for last seven days'}
});
const providerPermissions=Object.freeze({shopify:['read_products','read_inventory'],amazon_sp:['product_listing'],google_merchant:[merchantPermission],meta_ads:['ads_read'],meta_pages:['read_insights','pages_read_engagement','pages_show_list'],ebay:[ebayPermission]});
export function commerceReadToolCatalog(){
 return Object.entries(defs).map(([name,v])=>({name,provider:v.provider,description:v.description,required_permissions:[...v.permissions],status:'credential_uncommissioned',live_verified:false,writes_enabled:false,additional_arguments:[...v.keys]}));
}
function validate(principal,operation,args){
 const d=defs[operation];
 if(!d||!Object.hasOwn(defs,operation)||!UUID.test(principal?.id||'')||!Array.isArray(principal.scopes)||!principal.scopes.includes('commerce:read')||!principal.scopes.includes('builder:read')||!exact(args,['connection_id','resource_id',...d.keys])||typeof args.connection_id!=='string'||!UUID.test(args.connection_id)||typeof args.resource_id!=='string')throw denied();
 const rid=args.resource_id;
 if(d.provider==='shopify'&&!shop.test(rid)||d.provider==='amazon_sp'&&(!amazonId.test(rid)||typeof args.sku!=='string'||!sku.test(args.sku)||typeof args.marketplace_id!=='string'||!amazonId.test(args.marketplace_id))||d.provider.startsWith('meta_')&&!numeric.test(rid)||d.provider==='google_merchant'&&!merchantAccount.test(rid)||d.provider==='ebay'&&(!ebaySeller.test(rid)||typeof args.sku!=='string'||!ebaySku.test(args.sku)))throw denied();
 return d;
}
function grantAllowed(g,p,d,args,now){
 return !!(g&&g.ownerId===p.id&&g.connectionId===args.connection_id&&g.provider===d.provider&&g.resourceId===args.resource_id&&g.consentVerified===true&&g.resourceVerified===true&&g.revoked===false&&typeof g.proofRef==='string'&&UUID.test(g.proofRef)&&Number.isFinite(g.expiresAt)&&g.expiresAt>now&&g.expiresAt-now<=3600000&&tokenShape(g.accessToken)&&Array.isArray(g.permissions)&&g.permissions.length<=10&&g.permissions.every(x=>providerPermissions[d.provider].includes(x))&&d.permissions.every(x=>g.permissions.includes(x))&&(d.provider!=='amazon_sp'||Object.hasOwn(regions,g.region)&&g.marketplaceId===args.marketplace_id)&&(d.provider!=='ebay'||(g.operation==='ebay_inventory_item'&&g.sellerId===args.resource_id&&g.sellerIdentityVerified===true&&g.sku===args.sku&&typeof g.grantId==='string'&&UUID.test(g.grantId)&&g.grantId===g.grantId.toLowerCase()&&Number.isSafeInteger(g.issuedAt)&&Number.isSafeInteger(g.expiresAt)&&g.issuedAt<=now&&now-g.issuedAt<=3600000&&g.expiresAt>g.issuedAt&&g.expiresAt-g.issuedAt<=3600000)));
}
const boundedArray=(x,n)=>{if(!Array.isArray(x)||x.length>n)throw denied();return x};
function normalize(op,json,args){
 if(!json||typeof json!=='object'||json.error||Array.isArray(json.errors)&&json.errors.length)throw denied();
 if(op.startsWith('shopify_')){
  if(json.data?.shop?.myshopifyDomain!==args.resource_id)throw denied();
  const nodes=boundedArray(op==='shopify_catalog'?json.data.products?.nodes:json.data.inventoryItems?.nodes,10);
  if(nodes.some(n=>typeof n?.id!=='string'||!(op==='shopify_catalog'?/^gid:\/\/shopify\/Product\/\d+$/:/^gid:\/\/shopify\/InventoryItem\/\d+$/).test(n.id)))throw denied();
  return nodes.map(n=>op==='shopify_catalog'?{id:n.id,title:text(n.title,180),status:text(n.status,30),updated_at:text(n.updatedAt,40)}:{id:n.id,sku:text(n.sku,80),tracked:n.tracked===true});
 }
 if(op==='amazon_listing'){
  if(json.sku!==args.sku)throw denied();
  const summaries=boundedArray(json.summaries,10);
  if(!summaries.length||summaries.some(x=>x?.marketplaceId!==args.marketplace_id))throw denied();
  return {sku:args.sku,summaries:summaries.map(x=>({marketplace_id:x.marketplaceId,asin:text(x.asin,30),product_type:text(x.productType,80),title:text(x.itemName,180),status:Array.isArray(x.status)?x.status.slice(0,10).map(y=>text(y,40)):[]}))};
 }
 if(op==='google_merchant_products'){
  const prefix='accounts/'+args.resource_id+'/products/';
  // Protobuf JSON may omit a repeated field when the account is empty.
  if(!Object.hasOwn(json,'products')&&Object.keys(json).some(k=>k!=='nextPageToken'))throw denied();
  const rows=boundedArray(Object.hasOwn(json,'products')?json.products:[],10);
  if(json.nextPageToken!==undefined&&(typeof json.nextPageToken!=='string'||json.nextPageToken.length>4096))throw denied();
  if(rows.some(p=>typeof p?.name!=='string'||p.name.length>512||typeof p.offerId!=='string'||!p.offerId.trim()||p.offerId.length>160||typeof p.contentLanguage!=='string'||!/^[a-z]{2}$/.test(p.contentLanguage)||typeof p.feedLabel!=='string'||!/^[A-Z0-9_-]{1,20}$/.test(p.feedLabel)||p.name!==prefix+(p.legacyLocal===true?'local~':'')+p.contentLanguage+'~'+p.feedLabel+'~'+p.offerId))throw denied();
  // Never return provider pagination tokens, raw HTML, descriptions, URLs or arbitrary fields.
  return {products:rows.map(p=>({offer_id:p.offerId,title:text(p.productAttributes?.title,180),content_language:text(p.contentLanguage,10),feed_label:text(p.feedLabel,20),archived:typeof p.archived==='boolean'?p.archived:null,last_updated:text(p.productStatus?.lastUpdateDate,40),reported_issue_count:Array.isArray(p.productStatus?.itemLevelIssues)?p.productStatus.itemLevelIssues.length:null})),has_more:typeof json.nextPageToken==='string'&&json.nextPageToken.length>0};
 }
 if(op==='ebay_inventory_item'){
  if(json.sku!==args.sku||(json.errors!==undefined))throw denied();
  const qty=json.availability?.shipToLocationAvailability?.quantity;
  if(qty!==undefined&&(!Number.isSafeInteger(qty)||qty<0||qty>1000000000))throw denied();
  if(json.condition!==undefined&&(typeof json.condition!=='string'||!/^[A-Z_]{2,40}$/.test(json.condition)))throw denied();
  if(json.locale!==undefined&&(typeof json.locale!=='string'||!/^[a-z]{2}_[A-Z]{2}$/.test(json.locale)))throw denied();
  // Minimal selected-SKU metadata only: no description, aspects, image URLs,
  // package weight/dimensions, location keys or arbitrary provider fields.
  return {sku:args.sku,title:text(json.product?.title,180),brand:text(json.product?.brand,80),condition:json.condition??null,locale:json.locale??null,quantity:qty??null};
 }
 if(op==='meta_ad_insights'){
  const data=boundedArray(json.data,10);
  if(data.some(x=>x?.account_id!==args.resource_id))throw denied();
  return data.map(x=>({account_id:x.account_id,spend:amount(x.spend),impressions:amount(x.impressions),clicks:amount(x.clicks),date_start:text(x.date_start,10),date_stop:text(x.date_stop,10)}));
 }
 const rows=boundedArray(json.data,2);
 if(rows.some(x=>!metrics.includes(x?.name)||x.period!=='day'||typeof x.id!=='string'||x.id!==args.resource_id+'/insights/'+x.name+'/day'))throw denied();
 return rows.map(x=>({metric:x.name,period:'day',values:boundedArray(x.values,10).map(v=>({value:amount(v?.value),end_time:text(v?.end_time,40)}))}));
}
/** Construct only fixed provider operation plans, no user-supplied URL/header.
 * Broker input is server-derived owner/resource/operation. A plan never leaves
 * the trusted provider transport boundary. */
export function commerceRequestPlan(operation,args,g,now){
 const d=defs[operation];
 if(!d)throw denied();
 if(d.provider==='shopify')return {operation,url:'https://'+args.resource_id+'/admin/api/'+SHOPIFY_GRAPH_VERSION+'/graphql.json',method:'POST',headers:{'X-Shopify-Access-Token':g.accessToken,'Content-Type':'application/json'},body:JSON.stringify({query:shopQueries[operation]})};
 if(d.provider==='amazon_sp'){
  const u=new URL('https://'+regions[g.region]+'/listings/2021-08-01/items/'+encodeURIComponent(args.resource_id)+'/'+encodeURIComponent(args.sku));
  u.searchParams.set('marketplaceIds',args.marketplace_id);u.searchParams.set('includedData','summaries');
  return {operation,url:u.href,method:'GET',headers:{'x-amz-access-token':g.accessToken,'x-amz-date':new Date(now).toISOString().replace(/[:-]|\.\d{3}/g,''),'User-Agent':'MCPFoundry/0.1 (Language=JavaScript)'}};
 }
 if(d.provider==='ebay'){
  return {operation,url:'https://api.ebay.com/sell/inventory/v1/inventory_item/'+encodeURIComponent(args.sku),method:'GET',headers:{Authorization:'Bearer '+g.accessToken}};
 }
 if(d.provider==='google_merchant'){
  return {operation,url:'https://merchantapi.googleapis.com/products/v1/accounts/'+args.resource_id+'/products?pageSize=10',method:'GET',headers:{Authorization:'Bearer '+g.accessToken}};
 }
 const u=new URL('https://graph.facebook.com/'+META_GRAPH_VERSION+'/'+(d.provider==='meta_ads'?'act_':'')+args.resource_id+'/insights');
 if(d.provider==='meta_ads'){u.searchParams.set('fields','account_id,spend,impressions,clicks,date_start,date_stop');u.searchParams.set('date_preset','last_7d');u.searchParams.set('level','account');u.searchParams.set('limit','10')}
 else{u.searchParams.set('metric',metrics.join(','));u.searchParams.set('period','day');u.searchParams.set('since',String(Math.floor(now/1000)-7*86400));u.searchParams.set('until',String(Math.floor(now/1000)))}
 return {operation,url:u.href,method:'GET',headers:{Authorization:'Bearer '+g.accessToken}};
}
/** The dedicated transport is private to this adapter. Validate route,
 * precise method/headers/body and fixed query-only GraphQL independently. */
export function validCommercePlan(p){
 try{
  const u=new URL(p.url);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!p.headers||!Object.hasOwn(defs,p.operation))return false;
  if(p.operation.startsWith('shopify_'))return shop.test(u.hostname)&&u.pathname==='/admin/api/'+SHOPIFY_GRAPH_VERSION+'/graphql.json'&&!u.search&&p.method==='POST'&&exact(p.headers,['X-Shopify-Access-Token','Content-Type'])&&tokenShape(p.headers['X-Shopify-Access-Token'])&&p.headers['Content-Type']==='application/json'&&p.body===JSON.stringify({query:shopQueries[p.operation]});
  if(p.method!=='GET'||p.body!==undefined)return false;
  if(p.operation==='amazon_listing')return Object.values(regions).includes(u.hostname)&&/^\/listings\/2021-08-01\/items\/[A-Z0-9]{5,30}\/[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(u.pathname)&&Array.from(u.searchParams.keys()).sort().join(',')==='includedData,marketplaceIds'&&amazonId.test(u.searchParams.get('marketplaceIds'))&&u.searchParams.get('includedData')==='summaries'&&exact(p.headers,['x-amz-access-token','x-amz-date','User-Agent'])&&tokenShape(p.headers['x-amz-access-token'])&&/^\d{8}T\d{6}Z$/.test(p.headers['x-amz-date'])&&p.headers['User-Agent']==='MCPFoundry/0.1 (Language=JavaScript)';
  if(p.operation==='ebay_inventory_item')return u.hostname==='api.ebay.com'&&/^\/sell\/inventory\/v1\/inventory_item\/[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(u.pathname)&&!u.search&&exact(p.headers,['Authorization'])&&/^Bearer [\x21-\x7e]{16,2048}$/.test(p.headers.Authorization);
  if(p.operation==='google_merchant_products')return u.hostname==='merchantapi.googleapis.com'&&/^\/products\/v1\/accounts\/[1-9][0-9]{0,19}\/products$/.test(u.pathname)&&u.search==='?pageSize=10'&&exact(p.headers,['Authorization'])&&/^Bearer [\x21-\x7e]{16,2048}$/.test(p.headers.Authorization);
  if(u.hostname!=='graph.facebook.com'||!exact(p.headers,['Authorization'])||!/^Bearer [\x21-\x7e]{16,2048}$/.test(p.headers.Authorization))return false;
  if(p.operation==='meta_ad_insights')return /^\/v27\.0\/act_[1-9][0-9]{4,29}\/insights$/.test(u.pathname)&&u.search==='?fields=account_id%2Cspend%2Cimpressions%2Cclicks%2Cdate_start%2Cdate_stop&date_preset=last_7d&level=account&limit=10';
  const since=Number(u.searchParams.get('since')),until=Number(u.searchParams.get('until'));
  return /^\/v27\.0\/[1-9][0-9]{4,29}\/insights$/.test(u.pathname)&&Array.from(u.searchParams.keys()).sort().join(',')==='metric,period,since,until'&&u.searchParams.get('metric')===metrics.join(',')&&u.searchParams.get('period')==='day'&&Number.isSafeInteger(since)&&since>0&&Number.isSafeInteger(until)&&until-since===7*86400;
 }catch{return false}
}
// The existing trusted broker must atomically compare the exact unrevoked grant,
// consume its ID once in its authoritative store, and return this bound receipt.
// No in-process replay cache can provide cross-worker/restart guarantees.
function ebayConsumeBinding(g){return {ownerId:g.ownerId,connectionId:g.connectionId,provider:g.provider,resourceId:g.resourceId,operation:g.operation,sellerId:g.sellerId,sku:g.sku,grantId:g.grantId,proofRef:g.proofRef,issuedAt:g.issuedAt,expiresAt:g.expiresAt,credentialDigest:createHash('sha256').update(g.accessToken).digest('hex')};}
function ebayConsumeAllowed(r,b,t,after){return !!(exact(r,['status','consumptionRef','consumedAt',...Object.keys(b)])&&r.status==='consumed'&&typeof r.consumptionRef==='string'&&UUID.test(r.consumptionRef)&&Object.keys(b).every(k=>r[k]===b[k])&&Number.isFinite(after)&&after>=t&&after<b.expiresAt&&Number.isFinite(r.consumedAt)&&r.consumedAt>=t&&r.consumedAt<=after&&r.consumedAt<b.expiresAt);}
export function createCommerceReader({resolveReadGrant,consumeReadGrant,request,now=Date.now}={}){
 if(typeof resolveReadGrant!=='function'||typeof request!=='function'||typeof now!=='function')throw Error('COMMERCE_NOT_COMMISSIONED');
 return Object.freeze({async read(principal,operation,args){
  const d=validate(principal,operation,args);
  try{
   if(d.provider==='ebay'&&typeof consumeReadGrant!=='function')throw denied();
   const resolved=await resolveReadGrant({ownerId:principal.id,connectionId:args.connection_id,resourceId:args.resource_id,provider:d.provider,operation,...(d.provider==='amazon_sp'?{marketplaceId:args.marketplace_id,sku:args.sku}:{}),...(d.provider==='ebay'?{sellerId:args.resource_id,sku:args.sku}:{})});
   const g=resolved&&Object.freeze({...resolved,permissions:Array.isArray(resolved.permissions)?Object.freeze([...resolved.permissions]):resolved.permissions});
   const t=now();if(!grantAllowed(g,principal,d,args,t))throw denied();
   const plan=commerceRequestPlan(operation,args,g,t);if(!validCommercePlan(plan))throw denied();
   let consumptionRef;
   if(d.provider==='ebay'){
    const binding=Object.freeze(ebayConsumeBinding(g));
    // No raw credential leaves the reader; its digest only binds the atomic comparison. Atomic broker denial/timeout/ambiguous
    // receipt is final for this call; never retry or replace the selected grant.
    const consumed=await consumeReadGrant(binding);
    const after=now();if(!ebayConsumeAllowed(consumed,binding,t,after))throw denied();consumptionRef=consumed.consumptionRef;
   }
   const data=await request(plan);
   const result=normalize(operation,data,args);
   if(now()>=g.expiresAt||JSON.stringify(result).includes(g.accessToken))throw denied();
   const out={provider:d.provider,operation,result,untrusted_content:true,evidence:{broker_proof_ref:g.proofRef,...(consumptionRef?{broker_consumption_ref:consumptionRef}:{}),selected_resource:args.resource_id,provider_reported_result:true,independent_outcome_verified:false},writes_enabled:false};
   if(JSON.stringify(out).includes(g.accessToken))throw denied();return out;
  }catch{throw denied()}
 }});
}
