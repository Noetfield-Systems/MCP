import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base='https://mcp.noetfield.com',email='frontier-qa-'+randomUUID()+'@foundry.invalid',password='Frontier-QA!'+randomUUID(),slug='frontier-'+randomUUID().slice(0,12);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark'}),page=await context.newPage();let registered=false;
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await mkdir('artifacts',{recursive:true});assert.equal((await page.goto(base+'/workspace')).status(),200);await page.waitForFunction(()=>document.querySelector('#session-state')?.textContent==='Sign in required');assert.ok(await page.locator('#signin').isVisible());assert.equal(await page.locator('#metric-servers').innerText(),'—');
 const reg=await context.request.post(base+'/api/auth/register',{data:{email,password}});assert.equal(reg.status(),201);registered=true;
 await page.reload();await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='0');assert.equal(await page.locator('#identity').innerText(),email);assert.equal(await page.locator('#metric-grants').innerText(),'0');
 for(const width of [1440,768,390]){await page.setViewportSize({width,height:900});await page.goto(base+'/studio/new');await page.locator('#new-server-form').waitFor();assert.equal(await page.locator('#home,#pricing,#pilot-form').count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'new server overflow '+width);await page.screenshot({path:'artifacts/studio-new-'+width+'.png'});}await page.goto(base+'/workspace#servers');await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='0');await page.locator('[data-section=servers]').click();await page.locator('#server-name').fill('Frontier acceptance draft');await page.locator('#server-slug').fill(slug);await page.locator('#create-server').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Draft created:'));
 const actual=await context.request.get(base+'/api/servers');assert.equal(actual.status(),200);const draft=(await actual.json()).servers.find(s=>s.slug===slug&&s.status==='draft');assert.ok(draft);assert.equal(await page.locator('#server-list .fw-row').filter({hasText:'Frontier acceptance draft'}).getByRole('link',{name:'Open Builder'}).getAttribute('href'),'/studio?server='+draft.id);
 await page.locator('#server-list .fw-row').filter({hasText:'Frontier acceptance draft'}).getByRole('link',{name:'Open Builder'}).click();await page.waitForFunction(()=>document.querySelector('#server-detail')?.textContent.includes('Frontier acceptance draft'));await page.goto(base+'/workspace#servers');await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='1');
 await page.goto(base+'/studio/keys');await page.locator('#panel-keys').waitFor({state:'visible'});await page.goto(base+'/studio/billing');await page.locator('#panel-billing').waitFor({state:'visible'});await page.goto(base+'/workspace#agents');await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='1');
 const key=await context.request.post(base+'/api/keys',{data:{label:'Frontier acceptance key',scopes:['google-workspace:read'],expires_in_seconds:600}});assert.equal(key.status(),201);const k=await key.json();assert.ok(k.key.id&&k.secret);
 await page.locator('#refresh').click();await page.locator('[data-section=agents]').click();await page.locator('#key-list').getByText('Frontier acceptance key · Active',{exact:true}).waitFor();await page.locator('#key-list .fw-row').filter({hasText:'Frontier acceptance key'}).getByRole('button',{name:'Revoke',exact:true}).click();await page.locator('#revoke-confirm').click();await page.locator('#key-list').getByText('Frontier acceptance key · Revoked',{exact:true}).waitFor();
 const readback=await context.request.get(base+'/api/keys');assert.ok((await readback.json()).keys.find(x=>x.id===k.key.id).revoked_at);const denied=await context.request.post(base+'/mcp/google-workspace',{headers:{Authorization:'Bearer '+k.secret,Accept:'application/json, text/event-stream'},data:{jsonrpc:'2.0',id:1,method:'tools/list'}});assert.equal(denied.status(),401);
 await page.locator('[data-section=gateway]').click();await page.locator('#gateway-provider').selectOption('judgeme');await page.locator('#gateway-run').click();await page.getByText('Discovery only',{exact:true}).waitFor();assert.match(await page.locator('#gateway-result').innerText(),/judgeme_get_product_rating_summary/);
 await page.locator('#gateway-operation').selectOption('read');await page.locator('#gateway-tool').fill('judgeme_get_product_rating_summary');await page.locator('#gateway-args').fill('{"product_handle":"qa-unconnected-product"}');await page.locator('#gateway-run').click();await page.getByText('Not completed',{exact:true}).waitFor();assert.equal(await page.locator('#gateway-result').innerText(),'JUDGEME_NOT_CONNECTED');
 await page.locator('[data-section=overview]').click();assert.equal(await page.locator('#metric-servers').innerText(),'1');
 for(const theme of ['light','dark']){
  await page.evaluate(t=>localStorage.setItem('foundry-theme-v4',t),theme);await page.reload();await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='1');
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:900});
   for(const section of ['overview','connections','servers','agents','activity','gateway','billing']){
    await page.locator('[data-section='+section+']').click();await page.locator('#'+section).waitFor({state:'visible'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'overflow '+section+' '+width);assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),theme);
    if(width===1440||section==='overview')await page.screenshot({path:'artifacts/frontier-'+theme+'-'+width+'-'+section+'.png',animations:'disabled'});
   }
  }
 }
 assert.deepEqual(errors,[]);console.log('FRONTIER_AUTHENTICATED_DRAFT_REVOKE_READBACK_RESPONSIVE_PASS_SYNTHETIC_ACCOUNT_ONLY');
}finally{if(registered){assert.equal((await context.request.delete(base+'/api/account',{data:{password}})).status(),200);console.log('FRONTIER_TEMPORARY_ACCOUNT_DELETED')}await browser.close()}
