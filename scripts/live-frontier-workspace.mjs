import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base='https://mcp.noetfield.com',email='frontier-qa-'+randomUUID()+'@foundry.invalid',password='Frontier-QA!'+randomUUID(),slug='frontier-'+randomUUID().slice(0,12);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark'}),page=await context.newPage();let registered=false;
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
}
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await mkdir('artifacts',{recursive:true});assert.equal((await page.goto(base+'/workspace')).status(),200);await page.waitForFunction(()=>document.querySelector('#session-state')?.textContent==='Sign in required');assert.ok(await page.locator('#signin').isVisible());assert.equal(await page.locator('#metric-servers').innerText(),'—');
 const reg=await context.request.post(base+'/api/auth/register',{data:{email,password}});assert.equal(reg.status(),201);registered=true;
 await page.reload();await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='0');assert.equal(await page.locator('#identity').innerText(),email);assert.equal(await page.locator('#metric-grants').innerText(),'0');
 await page.locator('[data-section=servers]').click();await page.locator('#server-name').fill('Frontier acceptance draft');await page.locator('#server-slug').fill(slug);await page.locator('#create-server').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Draft created:'));
 const actual=await context.request.get(base+'/api/servers');assert.equal(actual.status(),200);const draft=(await actual.json()).servers.find(s=>s.slug===slug&&s.status==='draft');assert.ok(draft);assert.equal(await page.locator('#server-list .fw-row').filter({hasText:'Frontier acceptance draft'}).getByRole('link',{name:'Open Builder'}).getAttribute('href'),'/?server='+draft.id+'#studio');
 await page.locator('#server-list .fw-row').filter({hasText:'Frontier acceptance draft'}).getByRole('link',{name:'Open Builder'}).click();await page.waitForFunction(()=>document.querySelector('#server-detail')?.textContent.includes('Frontier acceptance draft'));await page.goto(base+'/workspace#servers');await page.waitForFunction(()=>document.querySelector('#metric-servers')?.textContent==='1');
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
 // Real session, not a mocked /api/me result; check header without opening sidebar.
 await page.setViewportSize({width:390,height:844});
 for(const route of ['/','/chat','/workspace']){
  await page.goto(base+route);const header=page.locator('header .fd-account[data-fd-account="signed-in"]');
  await header.waitFor({state:'visible'});const trigger=header.locator('.fd-account-profile');assert.ok(await trigger.isVisible(),route+' account in header');
  const bounds=await trigger.boundingBox();assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=393,route+' account within viewport');
  if(route==='/chat'){assert.ok(await header.locator('.fd-account-name').isVisible());assert.equal(await header.locator('.fd-signed-label').innerText(),'Signed in');assert.ok(await header.locator('.fd-direct-logout').isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'Chat mobile header overflow');}
  assert.ok(await header.locator('.fd-account-name').isVisible());assert.ok(await header.locator('.fd-direct-logout').isVisible());
  assert.equal(await trigger.getAttribute('href'),'/account.html');await trigger.click();await page.waitForURL('**/account.html');await page.locator('#account-content').waitFor({state:'visible'});
 }
 await page.goto(base+'/chat');await page.locator('.fd-direct-logout').waitFor({state:'visible'});await page.locator('.fd-direct-logout').click();
 await page.waitForURL('**/signin?next=%2Fchat');assert.equal((await context.request.get(base+'/api/me')).status(),401);
 assert.equal((await context.request.post(base+'/api/auth/login',{data:{email,password}})).status(),200);
 console.log('MOBILE_HEADER_ACCOUNT_AND_SIGNOUT_PASS_SYNTHETIC_ACCOUNT_ONLY');
 assert.deepEqual(errors,[]);console.log('FRONTIER_AUTHENTICATED_DRAFT_REVOKE_READBACK_RESPONSIVE_PASS_SYNTHETIC_ACCOUNT_ONLY');
}finally{if(registered){assert.equal((await deleteAccountWithRetry()).status(),200);console.log('FRONTIER_TEMPORARY_ACCOUNT_DELETED')}await browser.close()}
