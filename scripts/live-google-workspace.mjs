import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base='https://mcp.noetfield.com',api='/api/integrations/google-agent',email='workspace-qa-'+randomUUID()+'@foundry.invalid',password='Foundry-QA!'+randomUUID();
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
let registered=false;
async function deleteAccountWithRetry(){
 let response;
 for(let attempt=0;attempt<4;attempt++){
  response=await context.request.delete(base+'/api/account',{data:{password}});
  if(response.status()!==429||attempt===3)return response;
  const seconds=Number(response.headers()['retry-after']||0);
  const delay=Math.max(1000,Math.min(60000,seconds>0?seconds*1000:5000*(attempt+1)));
  console.log('TEMP_ACCOUNT_CLEANUP_RETRY_AFTER_MS '+delay);
  await new Promise(resolve=>setTimeout(resolve,delay));
 }
 return response;
}const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
 // Check computed colors, not just the existence of a theme flag.
 async function assertTheme(theme){
  const result=await page.evaluate(()=>{
   const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
   const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
   const background=e=>{for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent')return c}return getComputedStyle(document.body).backgroundColor};
   const body=getComputedStyle(document.body),surface=background(document.querySelector('.gw-main'));
   const text=[...document.querySelectorAll('.gw-view h1,.gw-view h2,.gw-view h3,.gw-view p,.gw-view label,.gw-view select,.gw-view textarea,.gw-view code,.gw-view summary,.gw-view .gw-button')].filter(e=>e.getClientRects().length&&!e.disabled&&!e.closest('[hidden]')).map(e=>{const fg=lum(rgb(getComputedStyle(e).color)),bg=lum(rgb(background(e)));return {label:(e.textContent||e.tagName).trim().slice(0,35),fg:getComputedStyle(e).color,bg:background(e),ratio:(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)}});
   return {canvas:lum(rgb(body.backgroundColor)),surface:lum(rgb(surface)),scheme:getComputedStyle(document.body).colorScheme,text}
  });
  assert.equal(result.scheme,theme);
  assert.ok(theme==='light'?result.canvas>.7&&result.surface>.7:result.canvas<.1&&result.surface<.1,JSON.stringify(result));
  for(const x of result.text)assert.ok(x.ratio>=4.5,'contrast '+theme+' '+JSON.stringify(x));
 }
 for(const theme of ['light','dark']){
  await page.locator('#theme-toggle').click();await page.locator('[data-appearance-choice='+theme+']').click();
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:900});
   for(const view of ['connections','tools','client','activity','experience']){
    await page.locator('[data-view='+view+']').click();await page.locator('#'+view).waitFor({state:'visible'});
    await assertTheme(theme);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'overflow '+theme+' '+width+' '+view);
    if(width===1440||view==='client')await page.screenshot({path:'artifacts/workspace-'+theme+'-'+width+'-'+view+'.png',fullPage:true,animations:'disabled'});
   }
  }
 }
 await page.setViewportSize({width:1440,height:900});await page.locator('[data-view=connections]').click();await page.locator('#theme-toggle').click();await page.locator('[data-appearance-choice=light]').click();await page.reload();assert.equal(await page.locator('body').getAttribute('data-theme'),'light');await assertTheme('light');
 console.log('WORKSPACE_BOTH_THEMES_ALL_VIEWS_CONTRAST_4_5_AND_RESPONSIVE_PASS');
 const signup=await context.request.post(base+'/api/auth/register',{data:{email,password}});assert.equal(signup.status(),201);registered=true;
 await page.reload();await page.waitForFunction(()=>!document.querySelector('#send-feedback').disabled);
 assert.ok(await page.locator('#verify-calendar').isDisabled(),'unconnected account cannot run probe');
 const denied=await context.request.post(base+api+'/verify',{data:{service:'calendar'}});assert.equal(denied.status(),400);assert.equal((await denied.json()).error,'GOOGLE_SERVICE_NOT_CONNECTED');
 await page.locator('[data-view=experience]').click();await page.locator('#rating').selectOption('4');await page.locator('#category').selectOption('design');await page.locator('#note').fill('Synthetic browser QA; not customer feedback.');
 await page.locator('#send-feedback').click();await page.waitForFunction(()=>document.querySelector('#experience-status').textContent.includes('Feedback recorded:'));
 const duplicate=await context.request.post(base+api+'/feedback',{data:{rating:4,category:'design',note:'Synthetic browser QA'}});assert.equal(duplicate.status(),429);
 assert.deepEqual(errors,[]);console.log('WORKSPACE_BROWSER_ACTIVATION_AND_FEEDBACK_PASS_SYNTHETIC_ONLY');
}finally{if(registered){const r=await deleteAccountWithRetry();assert.equal(r.status(),200);console.log('TEMPORARY_ACCOUNT_AND_CASCADED_FEEDBACK_DELETED')}await browser.close()}
