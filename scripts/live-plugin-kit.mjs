import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base=(process.env.FOUNDRY_BASE_URL||'https://mcp.noetfield.com').replace(/\/$/,'');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];
page.on('pageerror',e=>errors.push(String(e.message).slice(0,200)));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
try {
 const deploy=await page.request.get(base+'/api/status');
 assert.equal(deploy.status(),200);const status=await deploy.json();
 if(process.env.GITHUB_SHA)assert.equal(status.deployment?.git_sha,process.env.GITHUB_SHA,'Canonical deployment has not converged to expected commit');
 const r=await page.goto(base+'/connect',{waitUntil:'domcontentloaded'});assert.equal(r.status(),200);
 await page.locator('a[href="/agent-kit/connect.html"]').click();
 await page.waitForFunction(()=>document.documentElement.dataset.kitReady==='true',undefined,{timeout:15000});
 for(const name of ['vscode-mcp.json','cursor-mcp.json','CONNECT.md']){
  await page.locator('#client').selectOption(name);
  await page.waitForFunction(n=>document.querySelector('#install').getAttribute('href')===n,name,{timeout:5000});
 }
 const manifest=await page.request.get(base+'/agent-kit/discovery-manifest.json');assert.equal(manifest.status(),200);
 const contract=await manifest.json();assert.equal(contract.first_operation,'get_commercial_offers');assert.equal(new URL(contract.product.homepage).origin,new URL(base).origin,'Installer manifest must use its served origin');
 const config=await page.request.get(base+'/agent-kit/vscode-private.example.json');assert.equal(config.status(),200);assert.equal((await config.json()).inputs[0].password,true);
 await page.locator('#check-api').click();await page.waitForFunction(()=>/^(PASS:|Not verified:)/.test(document.querySelector('#api-status').textContent),undefined,{timeout:15000});
 assert.match(await page.locator('#api-status').textContent(),/^PASS:/);
 const readback=JSON.parse(await page.locator('#api-result').textContent());assert.ok(readback.offers.length>0);assert.equal(readback.payment_collected,false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'mobile overflow');
 await mkdir('artifacts',{recursive:true});await page.screenshot({path:'artifacts/plugin-kit-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'desktop overflow');
 await page.screenshot({path:'artifacts/plugin-kit-desktop.png',fullPage:true});
 console.log('AGENT_KIT_DEPLOYED_BROWSER_PASS '+JSON.stringify({offers:readback.offers.length,first_operation:contract.first_operation,deployed_sha:status.deployment?.git_sha,client_selection:true,mobile:true,desktop:true}));
} catch(e){console.error('KIT_BROWSER_ERROR',JSON.stringify(errors));throw e;}finally{await browser.close();}
