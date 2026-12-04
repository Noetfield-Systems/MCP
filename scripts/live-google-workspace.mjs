import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base='https://mcp.noetfield.com',api='/api/integrations/google-agent',email='workspace-qa-'+randomUUID()+'@foundry.invalid',password='Foundry-QA!'+randomUUID();
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
let registered=false;const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await mkdir('artifacts',{recursive:true});
 assert.equal((await page.goto(base+'/google-workspace')).status(),200);
 await page.waitForFunction(()=>document.querySelector('#account-status').textContent==='Not signed in'&&document.querySelectorAll('#services .service').length===9);
 assert.equal(await page.locator('#services .service').count(),9);
 assert.ok(await page.locator('#verify-calendar').isDisabled());assert.ok(await page.locator('#send-feedback').isDisabled());
 await page.screenshot({path:'artifacts/google-workspace-desktop.png',fullPage:true,animations:'disabled'});
 assert.equal(await page.locator('#available-count').innerText(),'9');
 assert.equal(await page.locator('[data-view=connections]').getAttribute('aria-current'),'page');
 for(const view of ['tools','client','activity','experience','connections']){await page.locator('[data-view='+view+']').click();await page.locator('#'+view).waitFor({state:'visible'});assert.equal(await page.locator('.gw-view:visible').count(),1);assert.equal(await page.locator('[data-view='+view+']').getAttribute('aria-current'),'page')}
 await page.locator('#theme-toggle').click();assert.equal(await page.locator('body').getAttribute('data-theme'),'light');await page.screenshot({path:'artifacts/google-workspace-light.png',fullPage:true,animations:'disabled'});await page.locator('#theme-toggle').click();
 for(const width of [390,768]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'horizontal overflow '+width);await page.screenshot({path:'artifacts/google-workspace-'+width+'.png',fullPage:true,animations:'disabled'})}
 const signup=await context.request.post(base+'/api/auth/register',{data:{email,password}});assert.equal(signup.status(),201);registered=true;
 await page.reload();await page.waitForFunction(()=>!document.querySelector('#send-feedback').disabled);
 assert.ok(await page.locator('#verify-calendar').isDisabled(),'unconnected account cannot run probe');
 const denied=await context.request.post(base+api+'/verify',{data:{service:'calendar'}});assert.equal(denied.status(),400);assert.equal((await denied.json()).error,'GOOGLE_SERVICE_NOT_CONNECTED');
 await page.locator('[data-view=experience]').click();await page.locator('#rating').selectOption('4');await page.locator('#category').selectOption('design');await page.locator('#note').fill('Synthetic browser QA; not customer feedback.');
 await page.locator('#send-feedback').click();await page.waitForFunction(()=>document.querySelector('#experience-status').textContent.includes('Feedback recorded:'));
 const duplicate=await context.request.post(base+api+'/feedback',{data:{rating:4,category:'design',note:'Synthetic browser QA'}});assert.equal(duplicate.status(),429);
 assert.deepEqual(errors,[]);console.log('WORKSPACE_BROWSER_ACTIVATION_AND_FEEDBACK_PASS_SYNTHETIC_ONLY');
}finally{if(registered){const r=await context.request.delete(base+'/api/account',{data:{password}});assert.equal(r.status(),200);console.log('TEMPORARY_ACCOUNT_AND_CASCADED_FEEDBACK_DELETED')}await browser.close()}
