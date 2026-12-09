// Real Chromium acceptance against deployed Production, not a DOM mock.
// The disposable .invalid account is deleted in finally, even after a failure.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const suffix=randomUUID().slice(0,12),email='conformance-browser-'+suffix+'@foundry.invalid';
const password='Foundry-E2E!'+randomUUID();
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}});
const page=await context.newPage();
let registered=false;
const errors=[];
const operationTimes=[];const wait=ms=>new Promise(r=>setTimeout(r,ms));
context.on('request',r=>{try{const u=new URL(r.url());if(u.origin===new URL(base).origin&&!(/^\/[a-z0-9_-]+\.(?:css|js|mjs|ico|png|svg|webp|woff2)$/i.test(u.pathname)&&['GET','HEAD'].includes(r.method())))operationTimes.push(Date.now())}catch{}});
async function reserveOperationWindow(){const recent=operationTimes.filter(t=>t>Date.now()-60000);if(recent.length>=110){const delay=Math.max(0,recent[0]+60050-Date.now());if(delay){console.log('BROWSER_QA_OPERATION_BUDGET_COOLDOWN_MS '+delay);await wait(delay)}}}
// This endpoint is read-only. Honor Retry-After rather than treating shared-runner
// rate limiting as a product regression or retrying a non-idempotent write.
async function postReadOnlyWithRateLimitRetry(url,data){
 let response;
 for(let attempt=0;attempt<4;attempt++){
  await reserveOperationWindow();
  response=await page.request.post(url,{data});
  if(response.status()!==429||attempt===3)return response;
  const seconds=Number(response.headers()['retry-after']||0);
  const delay=Math.max(1000,Math.min(60000,seconds>0?seconds*1000:5000*(attempt+1)));
  console.log('READ_ONLY_COMMERCE_RETRY_AFTER_MS '+delay);
  await wait(delay);
 }
 return response;
}
page.on('pageerror',error=>errors.push(error.message));
page.on('response',response=>{if(response.url().endsWith('/api/auth/register')&&response.status()===201)registered=true;});
async function click(selector){await page.locator(selector).click({timeout:15000});}
try{
 // Probe the real Google token endpoint through the branded production callback
 // with a deliberately invalid code. No account consent or token is fabricated.
 // A valid client configuration must reject the code, not reject the client.
 const canonical='https://mcp.noetfield.com';
 const start=await fetch(canonical+'/api/auth/social/google/start?return_to=%2Fchat',{redirect:'manual',signal:AbortSignal.timeout(20000)});
 assert.equal(start.status,303,'Google authorization start');
 const authorization=new URL(start.headers.get('location'));
 assert.equal(authorization.origin,'https://accounts.google.com');
 assert.equal(authorization.searchParams.get('redirect_uri'),canonical+'/api/auth/social/google/callback');
 assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
 const state=authorization.searchParams.get('state');
 const cookie=start.headers.getSetCookie().find(c=>c.startsWith('mcpf_identity_flow='))?.split(';')[0];
 assert.ok(state&&cookie,'Google state and browser binding');
 const callback=await fetch(canonical+'/api/auth/social/google/callback?'+new URLSearchParams({state,code:'invalid-diagnostic-'+randomUUID()}),{redirect:'manual',headers:{cookie},signal:AbortSignal.timeout(20000)});
 assert.equal(callback.status,303,'Google token exchange diagnostic response');
 const failure=new URL(callback.headers.get('location'),canonical).searchParams.get('auth_error');
 assert.equal(failure,'OAUTH_CODE_REJECTED','Google token exchange diagnostic: '+String(failure));
 console.log('GOOGLE_REAL_PROVIDER_INVALID_CODE_REJECTED_CLIENT_CONFIGURATION_PROBE_PASS_NOT_HUMAN_LOGIN');
 const opened=await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:30000});
 assert.equal(opened.status(),200);
 await mkdir('artifacts',{recursive:true});
 await page.locator('.preview-shell').waitFor({state:'visible',timeout:15000});
 assert.equal(await page.locator('.preview-shell [data-wb-tab]').count(),3,'approved Builder tabs are present');
  await page.locator('[data-wb-tab="result"]').click();
  assert.equal(await page.locator('#wb-code-kind').innerText(),'ILLUSTRATIVE JSON','Builder preview tabs work without claiming live requests');
  await page.locator('[data-wb-tab="definition"]').click();
 assert.equal(await page.locator('.showcase-section .showcase-card').count(),3,'original showcase still has three workflow cards');
 assert.equal(await page.locator('.faq-item').count(),10);
 await page.locator('.faq-item').first().locator('summary').click();
 assert.equal(await page.locator('.faq-item').first().evaluate(el=>el.open),true,'FAQ opens using native details');
 await page.locator('.faq-item').first().locator('summary').click();
 await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 await page.waitForTimeout(100);
 await page.screenshot({path:'artifacts/foundry-desktop.png',fullPage:true,animations:'disabled'});
 const priceLink=page.locator('.featured-price .btn');
 assert.equal(await priceLink.getAttribute('href'),'#implementation','custom plan CTA uses an active commercial funnel');
 assert.ok((await page.locator('.frontier-proof').innerText()).includes('Official MCP Registry'),'avoid unsupported self-host portability claim');
 assert.equal(await page.locator('.quickstart-offer').count(),1,'fixed-scope commercial offer is visible');
 const link=page.locator('.quickstart-purchase .btn');
 assert.equal(await link.getAttribute('href'),'https://buy.stripe.com/5kQ7sMaLm81SeWSfPu1Nu0j','real account-specific live Stripe Checkout link');
 assert.match(await page.locator('.quickstart-purchase').innerText(),/CA\$199/,'price and currency are explicit');
 assert.match(await page.locator('.quickstart-disclosure').innerText(),/Excludes private upstream credentials/,'bounded deliverable scope disclosed');

 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 await page.waitForTimeout(100);
 await page.screenshot({path:'artifacts/foundry-mobile.png',fullPage:true,animations:'disabled'});
 await page.goto(base+'/developers',{waitUntil:'domcontentloaded',timeout:20000});
 assert.ok((await page.locator('.docs-section').count())>=7,'complete customer-facing technical docs');
 await page.screenshot({path:'artifacts/foundry-developers-mobile.png',fullPage:true,animations:'disabled'});
 await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('#menu-toggle').click();
 assert.equal(await page.locator('#menu-toggle').getAttribute('aria-expanded'),'true','mobile navigation opens');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#menu-toggle').getAttribute('aria-expanded'),'false','Escape closes navigation');
 const viewport=await page.evaluate(()=>({screen:innerWidth,content:document.documentElement.scrollWidth}));
 assert.ok(viewport.content<=viewport.screen+3,'mobile page does not overflow horizontally: '+JSON.stringify(viewport));
 // Canonical design system acceptance: every public page uses the same
 // header, footer, typography, focusable mobile menu and no horizontal overflow.
 const publicRoutes=['/','/solutions','/providers','/readiness','/blueprints','/web3','/collaborate','/marketplace',
  '/channel',
  '/agency',
  '/launch','/passport','/doctor','/lab',
  '/connect','/developers','/team','/oauth','/operator','/order','/privacy'];
 const expectedNav=['Product','Marketplace','Solutions','Business','Developers','Partners'];
 let canonicalMobileHeaderHeight;
 for(const route of publicRoutes){
   const response=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:20000});
   assert.equal(response.status(),200,'public page '+route+' is live');
   assert.equal(await page.locator('header.foundry-nav').count(),1,'canonical header: '+route);
   assert.equal(await page.locator('footer.foundry-footer').count(),1,'canonical footer: '+route);
   const identity=page.locator('header.foundry-nav > .fd-primary-account');
   await identity.locator('.fd-account-signin').waitFor({state:'visible',timeout:15000});
   try{await page.waitForFunction(()=>document.querySelector('header.foundry-nav > .fd-primary-account')?.dataset.fdAccount==='guest');}
   catch(error){console.error('GUEST_HEADER_STATE_DIAGNOSTIC',route,await identity.getAttribute('data-fd-account'),await identity.locator('.fd-account-status').textContent());throw error;}
   const values=await page.evaluate(()=>{
     const header=document.querySelector('header.foundry-nav');
     const account=header.querySelector('.fd-primary-account');
     const h=header.getBoundingClientRect(),a=account.getBoundingClientRect();
     return {
       width:innerWidth,scroll:document.documentElement.scrollWidth,
       headerHeight:Math.round(h.height),
       identityContained:a.width>0&&a.height>0&&a.left>=h.left-1&&a.right<=h.right+1&&a.top>=h.top-1&&a.bottom<=h.bottom+1,
       font:getComputedStyle(document.body).fontFamily,
       background:getComputedStyle(document.body).backgroundColor,
       links:[...document.querySelectorAll('#primary-nav > a')].map(a=>a.textContent.trim()),
       theme:[...document.styleSheets].some(x=>x.href?.includes('/ui-system.css'))
     };
   });
   assert.deepEqual(values.links,expectedNav,'same navigation across '+route);
   // Compare the settled, two-row guest header across routes. Retain a compact layout and visible identity.
   canonicalMobileHeaderHeight??=values.headerHeight;
   assert.equal(values.headerHeight,canonicalMobileHeaderHeight,'same two-row mobile header height on '+route);
   assert.ok(values.headerHeight>=100&&values.headerHeight<=130,'compact two-row mobile header on '+route+': '+values.headerHeight);
   assert.ok(values.identityContained,'account controls contained in canonical header on '+route);
   assert.ok(values.font.includes('Inter'),'consistent brand body font '+route);
   assert.ok(values.theme,'shared design tokens loaded on '+route);
   if(values.scroll>values.width+3){
     const offenders=await page.evaluate(()=>[...document.querySelectorAll('body *')]
       .map(el=>({el,r:el.getBoundingClientRect()}))
       .filter(({el,r})=>r.width>0&&r.right>innerWidth+3&&
         getComputedStyle(el).position!=='fixed'&&getComputedStyle(el).display!=='none')
       .sort((a,b)=>b.r.right-a.r.right).slice(0,12)
       .map(({el,r})=>({tag:el.tagName,selector:el.className?.toString().slice(0,80)||el.id,
         right:Math.round(r.right),width:Math.round(r.width),text:el.textContent?.trim().slice(0,40)})));
     throw new Error('mobile overflow on '+route+': '+JSON.stringify({values,offenders}));
   }
   const button=page.locator('#menu-toggle');
   await button.click();
   assert.equal(await button.getAttribute('aria-expanded'),'true','mobile menu opens on '+route);
   await page.keyboard.press('Escape');
   assert.equal(await button.getAttribute('aria-expanded'),'false','Escape closes mobile menu on '+route);
   if(['/solutions','/readiness','/blueprints','/web3','/collaborate','/marketplace','/developers'].includes(route)){
     const label=route.slice(1);
     await page.screenshot({path:'artifacts/foundry-'+label+'-mobile.png',fullPage:true,animations:'disabled'});
   }
 }
 // Commerce release acceptance: exercise canonical public identity, not just infrastructure URL.
 // This reads the four published checkout destinations; it does not create a checkout or charge.
 const commerceBase='https://mcp.noetfield.com';
 const commerceExpected=[
  ['shopify_token_review','shopify-auth-assessment','USD',29900,'https://buy.stripe.com/9B63cwcTu6XObKG7iY1Nu0t','US$299'],
  ['shopify_token_review','shopify-auth-assessment','CAD',69000,'https://buy.stripe.com/9B64gAf1Cfuk3ea9r61Nu0m','CA$690'],
  ['gadget_dependency_review','gadget-assessment','USD',75000,'https://buy.stripe.com/9B6eVebPq5TKcOKbze1Nu0l','US$750'],
  ['gadget_dependency_review','gadget-assessment','CAD',105000,'https://buy.stripe.com/28EcN6cTugyoaGCfPu1Nu0n','CA$1,050']
 ];
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:844});
  const response=await page.goto(commerceBase+'/commerce',{waitUntil:'domcontentloaded',timeout:30000});
  assert.equal(response.status(),200,'canonical commerce is live');
  assert.equal(new URL(page.url()).origin,commerceBase,'branded production identity retained');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),commerceBase+'/commerce');
  const offerSection=page.locator('#commerce-offers');
  await offerSection.waitFor({state:'visible',timeout:15000});
  for(const [,,currency,,url,label] of commerceExpected){
   const cta=offerSection.locator('a[href="'+url+'"]');
   assert.equal(await cta.count(),1,'one prominent '+currency+' checkout handoff per assessment');
   assert.ok(await cta.isVisible(),'checkout handoff visible at viewport '+width);
   assert.ok((await cta.innerText()).includes(label),'human display price matches '+label);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'commerce horizontal overflow at '+width);
  await page.screenshot({path:'artifacts/foundry-commerce-'+width+'.png',fullPage:true,animations:'disabled'});
 }
 const commerceCatalogResponse=await page.request.get(commerceBase+'/api/agent-commerce');
 assert.equal(commerceCatalogResponse.status(),200);
 const commerceCatalog=await commerceCatalogResponse.json();
 assert.equal(commerceCatalog.payment_collected,false);
 const commerceDiscoveryResponse=await page.request.get(commerceBase+'/llms.txt');
 assert.equal(commerceDiscoveryResponse.status(),200);
 assert.match(commerceDiscoveryResponse.headers()['content-type']??'',/^text\/plain/i);
 const commerceDiscovery=await commerceDiscoveryResponse.text();
 for(const [problem,id,currency,price,url] of commerceExpected){
  const offer=commerceCatalog.commerce_offers.find(o=>o.id===id);
  assert.ok(offer,'catalog includes '+id);
  const option=offer.currency_options.find(o=>o.currency===currency);
  assert.equal(option.price_minor,price);
  assert.equal(option.purchase.url,url);
  assert.ok(commerceDiscovery.includes(url),'public discovery includes checkout handoff');
  const response=await postReadOnlyWithRateLimitRetry(commerceBase+'/api/agent-commerce/recommend',{commerce_problem:problem,currency});
  assert.equal(response.status(),200);
  const result=await response.json();
  assert.equal(result.route,id);assert.equal(result.selected_currency,currency);
  assert.equal(result.price_minor,price);assert.equal(result.next_url,url);
  assert.equal(result.payment_collected,false);assert.equal(result.booking_confirmed,false);
 }
 const badCommerce=await page.request.post(commerceBase+'/api/agent-commerce/recommend',{data:{commerce_problem:'unknown',currency:'USD'}});
 assert.equal(badCommerce.status(),400,'invalid commercial recommendation rejected');
 console.log('COMMERCE_CANONICAL_READBACK_PASS '+JSON.stringify({offers:2,checkout_handoffs:4,viewports:[1440,390],catalog:true,recommendation:true,discovery:true,hosted_checkout_opened:false,payment_collected:false}));
 // Commission C: deployed generated bundle and functional CSP-safe browser interaction.
 await page.goto(base+'/connect',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('a[href="/agent-kit/connect.html"]').click();
 await page.waitForFunction(()=>document.documentElement.dataset.kitReady==='true',undefined,{timeout:15000});
 await page.locator('#client').selectOption('vscode-mcp.json');
 await page.waitForFunction(()=>document.querySelector('#install').getAttribute('href')==='vscode-mcp.json');
 const manifest=await page.request.get(base+'/agent-kit/discovery-manifest.json');assert.equal(manifest.status(),200);
 const contract=await manifest.json();assert.equal(contract.first_operation,'get_commercial_offers');
 const config=await page.request.get(base+'/agent-kit/vscode-private.example.json');assert.equal(config.status(),200);assert.equal((await config.json()).inputs[0].password,true);
 const missing=await page.request.get(base+'/agent-kit/unknown.json');assert.equal(missing.status(),404);
 await page.locator('#check-api').click();
 await page.waitForFunction(()=>document.querySelector('#api-status').textContent.startsWith('PASS:'),undefined,{timeout:15000});
 const readback=JSON.parse(await page.locator('#api-result').textContent());
 assert.ok(readback.offers.length>0);assert.equal(readback.payment_collected,false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'kit mobile no horizontal overflow');
 await page.screenshot({path:'artifacts/foundry-agent-kit-mobile.png',fullPage:true,animations:'disabled'});
 console.log('AGENT_KIT_DEPLOYED_BROWSER_PASS '+JSON.stringify({offers:readback.offers.length,first_operation:contract.first_operation}));
 // GA: check both new buyer-facing routes as functioning customer journeys.
 await page.goto(base+'/readiness',{waitUntil:'domcontentloaded',timeout:20000});
 assert.equal(await page.locator('#readiness-assessment fieldset').count(),6);
 await page.locator('input[name="source"][value="public"]').check();
 await page.locator('input[name="docs"][value="openapi"]').check();
 await page.locator('input[name="job"][value="clear"]').check();
 await page.locator('input[name="operations"][value="read"]').check();
 await page.locator('input[name="access"][value="public"]').check();
 await page.locator('input[name="client"][value="selected"]').check();
 await page.locator('#readiness-assessment button[type="submit"]').click();
 assert.equal(await page.locator('#rdy-result').isVisible(),true,'public readiness returns actionable response with no login');
 assert.equal(await page.locator('#rdy-accept').isChecked(),false,'no silent contact consent');
 assert.equal(await page.locator('#rdy-marketing').isChecked(),false,'no silent marketing consent');
 await page.goto(base+'/blueprints',{waitUntil:'domcontentloaded',timeout:20000});
 assert.equal(await page.locator('.bp-card').count(),10,'ten truthful buyer solution blueprints');
 assert.ok((await page.locator('main').innerText()).includes('not completed client projects'),'no fictional client case studies');
 // Strategy V3: customer-owned public API docs may include a safe install link.
 await page.goto(base+'/connect',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('#client-slug').fill('public-docs-example');
 await page.locator('#docs-embed-code').waitFor({state:'visible',timeout:12000});
 const embedMarkup=await page.locator('#docs-embed-code').innerText();
 assert.ok(embedMarkup.includes('/connect?server=public-docs-example'),'public API-docs share link generated');
 assert.ok(embedMarkup.includes('Use with AI'),'installation widget provides explicit label');
 assert.ok(!embedMarkup.includes('Bearer'),'never export credentials in public docs');
 assert.equal(await page.locator('#docs-embed-copy').isEnabled(),true,'public docs embed is copyable');
 await page.locator('#client-private').check();
 assert.equal(await page.locator('#docs-embed-copy').isEnabled(),false,'private server embed is disabled');
 assert.equal(await page.locator('#docs-embed-code').innerText(),'','private configuration is not exported into public docs');
 await page.setViewportSize({width:768,height:1024});
 for(const route of publicRoutes){
   const resp=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:20000});
   assert.equal(resp.status(),200,'tablet route '+route);
   const metric=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   if(metric.scroll>metric.width+3){
     const offenders=await page.evaluate(()=>[...document.querySelectorAll('body *')]
       .map(el=>({el,r:el.getBoundingClientRect()}))
       .filter(({el,r})=>r.width>0&&r.right>innerWidth+3&&
         getComputedStyle(el).position!=='fixed'&&getComputedStyle(el).display!=='none')
       .sort((a,b)=>b.r.right-a.r.right).slice(0,12)
       .map(({el,r})=>({tag:el.tagName,name:el.className?.toString().slice(0,80)||el.id,
          right:Math.round(r.right),width:Math.round(r.width),text:el.textContent?.trim().slice(0,40)})));
     throw Error('tablet overflow on '+route+': '+JSON.stringify({metric,offenders}));
   }
 }
 await page.setViewportSize({width:1440,height:900});
 for(const route of ['/','/solutions','/readiness','/blueprints','/web3','/collaborate','/developers','/marketplace','/connect','/team','/oauth','/operator','/order','/privacy','/providers','/launch','/passport','/doctor','/lab','/agency','/channel']){
   const response=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:20000});
   assert.equal(response.status(),200,'desktop page '+route);
   const metrics=await page.evaluate(()=>({
     viewport:innerWidth,scroll:document.documentElement.scrollWidth,
     header:Math.round(document.querySelector('header.foundry-nav').getBoundingClientRect().height),
     headerBg:getComputedStyle(document.querySelector('header.foundry-nav')).backgroundColor
   }));
   assert.equal(metrics.header,70,'consistent desktop header height on '+route);
   assert.ok(metrics.scroll<=metrics.viewport+3,'no desktop horizontal overflow on '+route+': '+JSON.stringify(metrics));
   if(['/solutions','/web3','/collaborate','/connect'].includes(route)){
     await page.screenshot({path:'artifacts/foundry-'+route.slice(1)+'-desktop.png',fullPage:true,animations:'disabled'});
   }
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto(base+'/collaborate',{waitUntil:'domcontentloaded',timeout:20000});
 assert.equal(await page.locator('[data-track]').count(),6,'six specific developer and partner paths');
 await page.locator('[data-track="web3_builder"]').click();
 assert.equal(await page.locator('#op-track').inputValue(),'web3_builder','role selection fills real opportunity form');
 assert.equal(await page.locator('#opportunity-form').count(),1,'operator-backed real opportunity form rendered');
 await page.screenshot({path:'artifacts/foundry-collaborate-mobile.png',fullPage:true,animations:'disabled'});
 await page.goto(base+'/web3',{waitUntil:'domcontentloaded',timeout:20000});
 await page.screenshot({path:'artifacts/foundry-web3-mobile.png',fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:20000});
 assert.equal(await page.locator('.growth-bridge-card').count(),3,'real business, web3 and partner paths on homepage');
 await page.locator('#auth-email').fill(email);
 await page.locator('#auth-password').fill(password);
 await reserveOperationWindow();
 const registration=page.waitForResponse(r=>r.url().endsWith('/api/auth/register')&&r.request().method()==='POST',{timeout:15000});
 await click('#auth-submit');
 const registeredResponse=await registration;
 const registrationError=registeredResponse.status()===201?'':((await registeredResponse.json().catch(()=>({}))).error||'UNKNOWN');
 assert.equal(registeredResponse.status(),201,'Studio registration HTTP '+registeredResponse.status()+' '+registrationError);
 await page.locator('#studio-app').waitFor({state:'visible',timeout:15000});
 // Issue a scoped credential through Studio, then inspect the persisted grant and revoke it.
 await click('[data-panel="keys"]');
 await page.locator('#key-scope').waitFor({state:'visible'});
 assert.equal(await page.locator('#key-scope').inputValue(),'read','least privilege default');
 await page.locator('#key-label').fill('Browser scoped acceptance');
 await page.locator('#key-scope').selectOption('managed');
 await page.locator('#key-expiry').selectOption('86400');
 await click('#create-key');
 await page.locator('#key-reveal').waitFor({state:'visible',timeout:15000});
 assert.ok((await page.locator('#key-reveal').textContent()).includes('fdy_'),'one-time key displayed');
 const savedKeys=await page.request.get(base+'/api/keys');
 assert.equal(savedKeys.status(),200);
 const savedGrant=(await savedKeys.json()).keys.find(k=>k.label==='Browser scoped acceptance');
 assert.deepEqual(savedGrant.scopes,['managed:invoke']);
 assert.ok(Date.parse(savedGrant.expires_at)>Date.now());
 assert.equal(Object.hasOwn(savedGrant,'secret'),false);
 await click('[data-panel="servers"]');
 assert.equal(await page.locator('#key-reveal').textContent(),'','one-time reveal cleared after leaving panel');
 await click('[data-panel="keys"]');
 const revokeButton=page.locator('[data-revoke="'+savedGrant.id+'"]');
 await revokeButton.waitFor({state:'visible'});
 assert.equal(await revokeButton.getAttribute('data-revoke'),savedGrant.id,'DOM revocation target equals persisted API key UUID');
 const revokeResponse=page.waitForResponse(r=>r.url().endsWith('/api/keys/'+savedGrant.id)&&r.request().method()==='DELETE');
 await click('[data-revoke="'+savedGrant.id+'"]');
 const revokeResult=await revokeResponse;
 assert.equal(revokeResult.status(),200);
 assert.equal((await revokeResult.json()).revoked,true,'actual server confirmed revocation');
 await page.waitForFunction(()=>document.querySelector('#key-list').textContent.includes('Revoked'),undefined,{timeout:15000});
 const revokedKeys=await page.request.get(base+'/api/keys');
 assert.ok((await revokedKeys.json()).keys.find(k=>k.id===savedGrant.id).revoked_at);
 assert.equal(await revokeButton.count(),0,'revoked row no longer offers revoke');
 console.log('STUDIO_SCOPED_KEY_ISSUE_READBACK_REVOKE_PASS');
 await click('[data-panel="servers"]');
 await page.locator('[data-template="hacker_news"]').waitFor({state:'visible',timeout:15000});
 await click('[data-template="hacker_news"]');
 await page.locator('#server-detail').waitFor({state:'visible',timeout:15000});
 await page.locator('#server-detail .tool-item').first().waitFor({state:'visible',timeout:15000});
 assert.ok((await page.locator('#server-detail .tool-item').count())>0,'real starter tools render without browser JS errors');
 await click('[data-tab="import openapi"]');
 await page.locator('#import-form').waitFor({state:'visible'});
 await click('#load-openapi-example');
 await page.waitForFunction(()=>{
   const form=document.querySelector('#import-form');
   return form?.querySelector('[name=document]')?.value?.includes('openapi: 3.1.0') &&
     form?.querySelector('[name=baseUrl]')?.value==='https://hacker-news.firebaseio.com';
 },undefined,{timeout:15000});
 await click('#preview-openapi');
 await page.locator('.openapi-preview-row').first().waitFor({state:'visible',timeout:12000});
 assert.equal(await page.locator('.openapi-preview-row').count(),2,'two real previewed GET operations');
 assert.equal(await page.locator('#server-detail .tool-item').count(),0,'preview does not write to the workspace view');
 await click('#import-form button[type="submit"]');
 await page.waitForFunction(()=>document.querySelectorAll('#server-detail .tool-item').length===3,undefined,{timeout:15000});

 await click('[data-tab="test"]');
 await page.locator('#test-form').waitFor({state:'visible'});
 await click('#test-form button');
 await page.waitForFunction(()=>{
   const result=document.querySelector('#test-result');
   return result&&result.textContent.includes('"ok": true');
 },undefined,{timeout:20000});
 await click('[data-tab="overview"]');
 await click('#publish-server');
 await page.waitForFunction(()=>{
   const target=document.querySelector('#server-detail');
   return target&&target.textContent.includes('SELECTED SERVER · published');
 },undefined,{timeout:15000});
 await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
 await page.locator('[data-copy="mcp-config"]').scrollIntoViewIfNeeded();
 assert.ok(await page.locator('[data-copy="mcp-config"]').evaluate(e=>{const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e===hit||e.contains(hit)}),'client config button not covered by runner or status toast');
 await click('[data-copy="mcp-config"]');
 const copied=await page.evaluate(()=>navigator.clipboard.readText());
 assert.ok(copied.includes('mcpServers')&&copied.includes(base+'/mcp/'),'real portable client configuration copied');
 const activation=await page.request.get(base+'/api/me/activation');
 assert.equal(activation.status(),200);
 const data=await activation.json();
 assert.ok(data.completed.template_started);
 assert.ok(data.completed.tool_test_succeeded);
 assert.ok(data.completed.server_published);
 assert.ok(!data.payments_collected,'no fake checkout revenue');
 const anonymous=await page.request.get(base+'/api/admin/funnel');
 assert.ok([403,503].includes(anonymous.status()),'operator data inaccessible without secret');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('#studio-app').isVisible(),true,'mobile workspace is visible');
 // The Lab is a real authenticated UI, not a promotional screenshot. Verify
 // the owner can load their existing server, and the mobile page does not overflow.
 const lab=await page.goto(base+'/lab',{waitUntil:'domcontentloaded',timeout:20000});
 assert.equal(lab.status(),200,'actual owner Test Lab page live');
 await page.locator('#load-servers').click();
 await page.waitForFunction(()=>document.querySelectorAll('#owner-server option').length>=2,undefined,{timeout:14000});
 await page.locator('#owner-server').selectOption({index:1});
 await page.locator('#owner-report h3').waitFor({state:'visible',timeout:14000});
 assert.ok((await page.locator('#owner-report').innerText()).includes('Recorded MCP calls'),'actual owner-only telemetry rendered');
 const labViewport=await page.evaluate(()=>({screen:innerWidth,content:document.documentElement.scrollWidth}));
 assert.ok(labViewport.content<=labViewport.screen+3,'Lab mobile layout has no horizontal overflow: '+JSON.stringify(labViewport));
 await page.screenshot({path:'artifacts/foundry-lab-mobile.png',fullPage:true,animations:'disabled'});
 // First Foundry Apps template: use the same disposable account and actual upstream.
 const appsPage=await page.goto(base+'/apps',{waitUntil:'domcontentloaded',timeout:20000});assert.equal(appsPage.status(),200);
 await page.locator('#apps-starter').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#apps-starter').disabled,undefined,{timeout:15000});
 await page.locator('#apps-starter').click();await page.waitForFunction(()=>!document.querySelector('#apps-compose').disabled,undefined,{timeout:25000});
 await page.locator('#apps-compose').click();await page.waitForFunction(()=>!document.querySelector('#apps-run').disabled,undefined,{timeout:25000});
 await page.locator('#apps-country').fill('CA');await page.locator('#apps-run').click();
 await page.waitForFunction(()=>document.querySelector('#apps-result-status').textContent.startsWith('succeeded')&&document.querySelector('#apps-country-result').textContent.includes('Canada'),undefined,{timeout:65000});
 const appReceipt=JSON.parse(await page.locator('#apps-receipt').textContent());assert.equal(appReceipt.status,'succeeded');assert.equal(appReceipt.output.verified,true);
 const actualCountry=JSON.parse(appReceipt.output.data.content[0].text)[1][0];assert.equal(actualCountry.iso2Code,'CA');assert.equal(actualCountry.name,'Canada');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'Apps mobile no overflow');
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#apps-country-result').textContent.includes('Canada'),undefined,{timeout:25000});
 assert.equal(JSON.parse(await page.locator('#apps-receipt').textContent()).id,appReceipt.id,'actual persisted receipt restored after reload');
 await page.screenshot({path:'artifacts/foundry-apps-mobile.png',fullPage:true,animations:'disabled'});
 console.log(JSON.stringify({classification:'REAL_BROWSER_FOUNDRY_APP_CONTROLLED_ACCOUNT',workflow_id:appReceipt.workflow_id,run_id:appReceipt.id,country:'CA',source_execution:true,persisted_readback:true,mobile:true,external_customer:false}));
 // Judge.me activation: test the actual account handoff without claiming merchant consent.
 await page.request.post(base+'/api/auth/logout',{data:{}});
 await page.goto(base+'/judgeme.html',{waitUntil:'domcontentloaded',timeout:20000});
 await page.locator('#jm-auth').waitFor({state:'visible',timeout:15000});
 assert.equal(await page.locator('#mode-login').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#jm-email').getAttribute('autocomplete'),'username');
 assert.equal(await page.locator('#jm-email').getAttribute('name'),'email');
 assert.equal(await page.locator('#jm-auth').getAttribute('method'),'post');
 assert.equal(await page.locator('#jm-password').getAttribute('autocomplete'),'current-password');
 await page.locator('[data-toggle-password="jm-password"]').click();
 assert.equal(await page.locator('#jm-password').getAttribute('type'),'text');
 await page.locator('[data-toggle-password="jm-password"]').click();
 const identityProviders=await (await page.request.get(base+'/api/auth/providers')).json();
 for(const p of ['google','github']){const link=page.locator('[data-provider="'+p+'"]');if(identityProviders[p])await link.waitFor({state:'visible'});else assert.equal(await link.isVisible(),false);}

 await page.locator('#mode-register').click();
 assert.equal(await page.locator('#jm-password').getAttribute('autocomplete'),'new-password');
 await page.locator('[data-generate-password="jm-password"]').click();
 const generatedPassword=await page.locator('#jm-password').inputValue();
 assert.ok(generatedPassword.length>=24&&/[A-Z]/.test(generatedPassword)&&/[a-z]/.test(generatedPassword)&&/[0-9]/.test(generatedPassword)&&/[^A-Za-z0-9]/.test(generatedPassword),'click-only strong password generation');
 assert.equal(await page.locator('[data-password-note="jm-password"]').isVisible(),true);
 await page.locator('#jm-password').fill('');

 await page.locator('#mode-login').click();
 await page.screenshot({path:'artifacts/judgeme-mobile-signin.png',fullPage:true,animations:'disabled'});
 const jmViewport=await page.evaluate(()=>({screen:innerWidth,content:document.documentElement.scrollWidth}));
 assert.ok(jmViewport.content<=jmViewport.screen+3,'Judge.me mobile layout has no horizontal overflow');
 await page.locator('#jm-email').fill(email);
 await page.locator('#jm-password').fill(password);
 await page.locator('#auth-submit').click();
 await page.locator('#store-action').waitFor({state:'visible',timeout:15000});
 await page.waitForFunction(()=>/Authorize Judge.me|temporarily unavailable/.test(document.querySelector('#status')?.textContent||''),undefined,{timeout:15000});
 assert.equal(new URL(page.url()).pathname,'/judgeme.html','login stays in integration setup');
 assert.equal(await page.locator('#account-action').isVisible(),false);
 const jm=await (await page.request.get(base+'/api/integrations/judgeme/status')).json();
 assert.equal(jm.connected,false,'fresh fixture has no merchant grant');
 assert.equal(await page.locator('#connect').isEnabled(),jm.configured);
 for(const width of [390,768,1440]){
   await page.setViewportSize({width,height:900});
   const sizes=await page.evaluate(()=>({screen:innerWidth,content:document.documentElement.scrollWidth}));
   assert.ok(sizes.content<=sizes.screen+3,'Judge.me no overflow at '+width);
 }
 await page.screenshot({path:'artifacts/judgeme-desktop-store.png',fullPage:true,animations:'disabled'});
 console.log('JUDGEME_INLINE_AUTH_BROWSER_PASS '+JSON.stringify({configured:jm.configured,connected:false,viewports:[390,768,1440],same_page:true}));
 // Reserve headroom for the real WebAuthn ceremony rather than weakening production rate limits.
 await reserveOperationWindow();
 // Real WebAuthn ceremony against production with Chromium virtual authenticator.
 const methods=await (await page.request.get(base+'/api/auth/providers')).json();
 assert.equal(methods.passkey,true,'passkey runtime available on production HTTPS origin');
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');
 const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 const beforePasskey=(await (await page.request.get(base+'/api/me')).json()).account.id;
 await page.goto(base+'/account.html',{waitUntil:'domcontentloaded'});
 await page.locator('#enroll-passkey').waitFor({state:'visible',timeout:15000});
 const optionsResponse=page.waitForResponse(r=>r.url().endsWith('/api/auth/passkeys/register/options')&&r.request().method()==='POST',{timeout:15000});
 const verifyResponse=page.waitForResponse(r=>r.url().endsWith('/api/auth/passkeys/register/verify')&&r.request().method()==='POST',{timeout:15000});verifyResponse.catch(()=>{});
 await page.locator('#enroll-passkey').click();
 const opt=await optionsResponse;assert.equal(opt.status(),200,'actual WebAuthn registration options');const passkeyRegistrationOptions=await opt.json();assert.equal(passkeyRegistrationOptions.options.rp.id,new URL(base).hostname,'WebAuthn relying party must match actual browser origin');
 let verified;try{verified=await verifyResponse}catch(error){console.error('PASSKEY_BROWSER_DIAGNOSTIC',await page.locator('#identity-error').textContent());throw error;}assert.equal(verified.status(),201,'actual WebAuthn registration created');
 await page.locator('.identity-passkey-row').waitFor({state:'visible',timeout:15000});
 assert.equal((await (await page.request.get(base+'/api/auth/passkeys')).json()).passkeys.length,1);
 await page.request.post(base+'/api/auth/logout',{data:{}});
 await page.goto(base+'/judgeme.html',{waitUntil:'domcontentloaded'});
 await page.locator('[data-passkey-login]').waitFor({state:'visible',timeout:15000});
 await page.locator('[data-passkey-login]').click();
 await page.locator('#store-action').waitFor({state:'visible',timeout:15000});
 assert.equal((await (await page.request.get(base+'/api/me')).json()).account.id,beforePasskey);
 assert.equal(new URL(page.url()).pathname,'/judgeme.html');
 assert.equal((await page.request.post(base+'/api/auth/passkeys/login/verify',{data:{credential:{id:'invalid'}}})).status(),400);
 await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId});await cdp.detach();
 console.log('FOUNDRY_PASSKEY_REAL_BROWSER_PASS '+JSON.stringify({registered:true,logged_in:true,same_account:true,return_to:'judgeme',missing_challenge_rejected:true,email_configured:methods.email,google_configured:methods.google,github_configured:methods.github}));
 assert.deepEqual(errors,[],'no uncaught production browser JavaScript error');
 console.log(JSON.stringify({result:'PASS',type:'REAL_CHROMIUM',signup:'PASS',starter:'PASS',overview:'PASS',source_test:'PASS',premium_hero:'PASS',canonical_12_page_design:'PASS',tablet_12_page_design:'PASS',two_market_growth:'PASS',partner_roles:'PASS',openapi_yaml_preview:'PASS',openapi_yaml_import:'PASS',faq:'PASS',mobile_menu:'PASS',published:'PASS',client_config:'PASS',scoped_key_studio:'PASS',observed_activation:'PASS',operator_scope:'PASS',mobile:'PASS',external_customer:false}));
}finally{
 if(registered){
   try {
     const response=await page.request.delete(base+'/api/account',{data:{password},timeout:12000});
     assert.equal(response.status(),200);
     console.log('BROWSER_FIXTURE_ACCOUNT_DELETED');
   }catch(e){console.error('BROWSER_TEST_CLEANUP_FAILED',String(e));process.exitCode=1;}
 }
 await browser.close();
}
