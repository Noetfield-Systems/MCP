// Native public commercial discovery. No account creation, quote issuance,
// external submission or checkout charge is performed by these functions.
const root='https://mcp.noetfield.com';
export function commercialOffers(){
 return {schema:'foundry.agent-commerce.v1',merchant:'MCP Foundry',currency:'CAD',
  service_categories:[
   {id:'readiness-audit',name:'Readiness Audit',description:'Identify MCP, authentication, API, tool-schema and named-client launch blockers; paid general audits require an agreed scope.',offer_ids:['shopify-auth-assessment','gadget-assessment'],free_diagnostics:[root+'/readiness',root+'/doctor'],scope_url:root+'/#implementation'},
   {id:'fix-and-ship',name:'Fix & Ship',description:'Repair or implement an eligible integration, test the agreed workflow, and deliver evidence and handoff. Private API, OAuth, write and submission work require a specific scope.',offer_ids:['public-api-quickstart','api-agent-launch','custom-mcp-integration','shopify-auth-migration','shopify-production-migration','shopify-multi-app-migration','gadget-implementation','white-label-sprint'],scope_url:root+'/#implementation'}
  ],
  offers:[
   {id:'public-api-quickstart',name:'Public API Quickstart',price_minor:19900,price_type:'fixed_one_time',scope:{apis:1,max_readonly_get_tools:3,public_https:true},delivery:['live upstream source test','supported client connection guidance','hosted MCP where supported'],exclusions:['OAuth','private upstream credentials','write methods','enterprise SLA'],purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/5kQ7sMaLm81SeWSfPu1Nu0j',payment_link_id:'plink_1Ud36QJ03eJkL57J0AE4NTHo',webhook_metadata:{merchant:'Noetfield Systems Inc',product:'mcp-foundry',offer:'public-get-quickstart',offer_version:'1'}},details:root+'/solutions'},
   {id:'api-agent-launch',name:'API Agent Launch',price_from_minor:79900,price_type:'indicative_scoped_quote',scope:{apis:1,max_readonly_get_tools:5,public_https:true},delivery:['two agreed real use cases','tested client connection','shareable installation page'],purchase:{kind:'request_scope',url:root+'/#agent-launch'}},
   {id:'custom-mcp-integration',name:'Custom MCP Integration',price_minor:250000,price_type:'fixed_scope_quote',scope:{apis:1,max_tools:3},delivery:['authorized API verification','acceptance tests','setup documentation','handover'],purchase:{kind:'request_scope',url:root+'/#implementation'},details:root+'/commerce#custom-mcp-integration'},
   {id:'self-serve',name:'Free Builder',price_minor:0,price_type:'free_with_existing_quotas',purchase:{kind:'self_serve',url:root+'/#studio'}}
  ],commerce_offers:[{id:'shopify-auth-assessment',name:'Shopify Authentication Assessment',currency:'USD',price_minor:29900,price_type:'fixed_one_time',purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/9B63cwcTu6XObKG7iY1Nu0t'},currency_options:[{currency:'USD',price_minor:29900,purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/9B63cwcTu6XObKG7iY1Nu0t'}},{currency:'CAD',price_minor:69000,purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/9B64gAf1Cfuk3ea9r61Nu0m'}}],booking:root+'/?service=custom&offer=shopify-auth-assessment#implementation',details:root+'/commerce'},{id:'shopify-auth-migration',name:'Shopify Migration Fix',currency:'USD',price_from_minor:149500,price_type:'indicative_scoped_quote',purchase:{kind:'request_scope',url:root+'/?service=custom&offer=shopify-auth-migration#implementation'},details:root+'/commerce'},{id:'shopify-production-migration',name:'Shopify Production Migration',currency:'USD',price_from_minor:299500,price_type:'indicative_scoped_quote',purchase:{kind:'request_scope',url:root+'/?service=custom&offer=shopify-auth-migration#implementation'},details:root+'/commerce#shopify-authentication'},{id:'shopify-multi-app-migration',name:'Shopify Multi-App Migration',currency:'USD',price_from_minor:750000,price_type:'indicative_scoped_quote',purchase:{kind:'request_scope',url:root+'/?service=custom&offer=shopify-auth-migration#implementation'},details:root+'/commerce#shopify-authentication'},{id:'gadget-assessment',name:'Gadget Migration Assessment',currency:'USD',price_minor:75000,price_type:'fixed_one_time',purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/9B6eVebPq5TKcOKbze1Nu0l'},currency_options:[{currency:'USD',price_minor:75000,purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/9B6eVebPq5TKcOKbze1Nu0l'}},{currency:'CAD',price_minor:105000,purchase:{kind:'buyer_completed_hosted_checkout',url:'https://buy.stripe.com/28EcN6cTugyoaGCfPu1Nu0n'}}],booking:root+'/?service=custom&offer=gadget-assessment#implementation',details:root+'/commerce'},{id:'gadget-implementation',name:'Gadget Migration Implementation',currency:'USD',price_from_minor:350000,price_type:'indicative_scoped_quote',purchase:{kind:'request_scope',url:root+'/?service=custom&offer=gadget-implementation#implementation'},details:root+'/commerce'},{id:'white-label-sprint',name:'White-label Engineering Sprint',currency:'USD',price_minor:299000,price_type:'fixed_scope_quote',purchase:{kind:'request_scope',url:root+'/?service=agency&offer=white-label-sprint#implementation'},details:root+'/commerce'}],readiness:root+'/readiness',enquiry:root+'/collaborate?track=api_business',payment_collected:false};
}
// Keep existing API-scope recommendations; add a read-only commerce path using
// the same published offer catalog and real hosted checkout URLs.
export const COMMERCE_PROBLEMS=Object.freeze({
 shopify_token_review:'shopify-auth-assessment',
 shopify_token_migration:'shopify-auth-migration',
 shopify_production_migration:'shopify-production-migration',
 shopify_multi_app_migration:'shopify-multi-app-migration',
 gadget_dependency_review:'gadget-assessment',
 gadget_cutover:'gadget-implementation',
 agency_delivery:'white-label-sprint'
});
export function recommendCommerceOffer(input){
 const problem=input?.commerce_problem;
 const currency=input?.currency??'USD';
 if(typeof problem!=='string'||!Object.hasOwn(COMMERCE_PROBLEMS,problem)||!['USD','CAD'].includes(currency))throw Error('INVALID_SCOPE');
 const offer=commercialOffers().commerce_offers.find(o=>o.id===COMMERCE_PROBLEMS[problem]);
 const selected=offer.currency_options?.find(o=>o.currency===currency);
 return {route:offer.id,reason:'MATCHES_REQUESTED_COMMERCE_WORKSTREAM',offer,
  requested_currency:currency,selected_currency:selected?.currency??null,
  price_minor:selected?.price_minor??null,
  next_url:selected?.purchase.url??offer.purchase.url,
  purchase_kind:selected?.purchase.kind??offer.purchase.kind,
  booking:offer.booking??offer.purchase.url,
  requires_written_quote:!selected||selected.purchase.kind==='request_scope',
  payment_collected:false,booking_confirmed:false,
  eligibility:'SELF_REPORTED_NEED_NOT_APP_INSPECTION'};
}
export function commercialDiscoveryText(){
 const catalog=commercialOffers();
 const out=['# MCP Foundry','', '> Independent API-to-agent and commerce engineering product. Canadian-headquartered seller, US-first and remote delivery.','',
 '## Public resources','- [Platform]('+root+'/): builder and account entry.',
 '- [Commerce engineering]('+root+'/commerce): Shopify authentication and Gadget migration assessments and scoped implementation.',
 '- [Developer documentation]('+root+'/developers): real MCP connection guidance.',
 '- [Marketplace]('+root+'/marketplace): published integrations and starter templates.',
 '- [Connect]('+root+'/connect): client setup.',
 '- [Commercial catalog]('+root+'/api/agent-commerce): current machine-readable offers.',
 '- [Privacy]('+root+'/privacy): privacy information.',
 '- [Full technical discovery]('+root+'/llms-full.txt): detailed technical and commercial routes.',
 '- [MCP server metadata]('+root+'/server.json): official remote connection metadata.',
 '- [Service status]('+root+'/api/status): current capability and configuration signals.',
 '', '## Service categories','- Readiness Audit: identify integration blockers; use free diagnostics or existing paid assessments; general audits are scoped.','- Fix & Ship: implement or repair, test and deliver; use eligible Quickstart checkout or request a written scope.','- [Engineering service paths]('+root+'/solutions#service-paths): existing purchase and proposal routes.','','## Commercial offers'];
 for(const offer of catalog.commerce_offers){
  out.push('- ['+offer.name+']('+offer.details+'): '+(offer.currency_options?offer.currency_options.map(o=>o.currency+' '+(o.price_minor/100).toFixed(2)+' — '+o.purchase.url).join('; '):(offer.price_from_minor?offer.currency+' '+(offer.price_from_minor/100).toFixed(2)+'+ — ':'')+'written scope and quote — '+offer.purchase.url));
 }
 out.push('', 'Checkout handoff does not establish payment or a confirmed delivery date. Private operations require authorized access. No partner endorsement or completed customer delivery is asserted.');
 return out.join('\n')+'\n';
}
export function recommendOffer(input){
 if(input&&Object.hasOwn(input,'commerce_problem'))return recommendCommerceOffer(input);
 if(!input||typeof input!=='object'||typeof input.public_https!=='boolean'||typeof input.requires_auth!=='boolean'||typeof input.requires_write!=='boolean'||!Number.isInteger(input.get_tools)||input.get_tools<1||input.get_tools>100||!Number.isInteger(input.api_count)||input.api_count<1||input.api_count>100)throw Error('INVALID_SCOPE');
 const catalog=commercialOffers();
 let route,reason;
 if(input.prefer_self_serve===true&&!input.requires_write&&input.public_https&&!input.requires_auth){route='self-serve';reason='PUBLIC_READONLY_SELF_SERVE';}
 else if(!input.public_https||input.requires_auth||input.requires_write||input.api_count>1||input.get_tools>5){route='scope_review';reason='CUSTOM_SCOPE_REQUIRES_REVIEW';}
 else if(input.get_tools<=3){route='public-api-quickstart';reason='MATCHES_PUBLISHED_QUICKSTART_SCOPE';}
 else {route='api-agent-launch';reason='MATCHES_INDICATIVE_LAUNCH_SCOPE';}
 return {route,reason,offer:catalog.offers.find(x=>x.id===route)||null,
  next_url:route==='scope_review'?catalog.enquiry:catalog.offers.find(x=>x.id===route).purchase.url,
  readiness:catalog.readiness,eligibility:'SELF_REPORTED_SCOPE_NOT_UPSTREAM_VERIFICATION',payment_collected:false};
}
