import assert from 'node:assert/strict';
import {mkdir,readFile,stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';
import {pdfFixture,docxFixture} from './knowledge-fixtures.mjs';
const routes=['/','/solutions','/providers','/readiness','/blueprints','/web3','/collaborate','/marketplace','/channel','/agency','/launch','/passport','/doctor','/lab','/connect','/developers','/team','/oauth','/operator','/order','/privacy','/commerce','/account.html','/judgeme.html','/email-auth.html','/google-workspace','/workspace','/design-system','/chat','/workspace-assets','/workflows','/explore'];
let server,base=process.env.FOUNDRY_BASE_URL;
if(!base){
 const dir=path.resolve('public'),mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
 server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname.startsWith('/api/')||u.pathname==='/healthz'){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"STATIC_VISUAL_QA_NO_BACKEND"}');return}let file=path.resolve(dir,'.'+decodeURIComponent(u.pathname));if(file!==dir&&!file.startsWith(dir+path.sep))throw Error();if(file===dir)file=path.join(dir,'index.html');else if(!path.extname(file))file+='.html';const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end('Not found')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark'});
const page=await context.newPage();const issues=[],records=[];
await mkdir('artifacts',{recursive:true});
try{
 await page.goto(base+'/');await page.waitForSelector('.fd-controls',{state:'attached'});
 await page.keyboard.press('Control+k');await page.locator('.fd-dialog[open]').waitFor();await page.locator('.fd-query').fill('Google Workspace');assert.ok(await page.locator('.fd-result-list a[href="/google-workspace"]').count());await page.keyboard.press('Escape');await page.locator('.fd-dialog[open]').waitFor({state:'hidden'});assert.equal(await page.locator('.fd-dialog[open]').count(),0);
 await page.goto(base+'/design-system');await page.waitForSelector('[data-edition=nocturne]');assert.equal(await page.locator('[data-edition]').count(),4);
 for(const [id,mode,canvas] of [['verdigris','light','rgb(225, 232, 225)'],['nocturne','dark','rgb(36, 33, 46)']]){
  await page.locator('[data-edition='+id+'] button').click();assert.equal(await page.locator('html').getAttribute('data-foundry-style'),id);
  for(const route of ['/','/workspace','/google-workspace','/marketplace','/design-system']){await page.goto(base+route);await page.waitForSelector('.fd-controls',{state:'attached'});assert.equal(await page.locator('html').getAttribute('data-foundry-style'),id);assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),mode);assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),canvas)}
  await page.screenshot({path:'artifacts/design-system-'+id+'.png',fullPage:true,animations:'disabled'});
 }
 await page.locator('[data-edition=carbon] button').click();await page.locator('#sample-name').fill('Preview QA');await page.locator('#sample-apply').click();assert.equal(await page.locator('#sample-title').innerText(),'Preview QA');await page.locator('#sample-reset').click();await page.goto(base+'/');
 const theme=page.locator('.foundry-nav .nav-actions [data-fd-theme]');await theme.click();await page.locator('[data-appearance-choice=light]').click();assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),'light');
 await theme.click();await page.locator('[data-appearance-choice=system]').click();assert.equal(await page.locator('html').getAttribute('data-foundry-preference'),'system');assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),'dark');
 await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>document.documentElement.dataset.foundryTheme==='light');assert.equal(await page.locator('html').getAttribute('data-foundry-preference'),'system');
 await page.goto(base+'/google-workspace');await page.waitForFunction(()=>document.body.dataset.theme==='light');assert.equal(await page.locator('html').getAttribute('data-foundry-preference'),'system');await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>document.body.dataset.theme==='dark');
 await page.locator('#theme-toggle').click();await page.locator('[data-appearance-choice=light]').click();await page.waitForFunction(()=>document.body.dataset.theme==='light');await page.emulateMedia({colorScheme:'dark'});assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),'light');await page.goto(base+'/');
 assert.equal(await page.locator('html').getAttribute('data-foundry-preference'),'light');console.log('APPEARANCE_LIGHT_DARK_SYSTEM_LIVE_MEDIA_AND_PERSISTENCE_PASS');
 await page.goto(base+'/chat');await page.waitForSelector('#composer');assert.equal(await page.locator('#send').isDisabled(),true);assert.equal(await page.locator('#export').isDisabled(),true);
 await page.locator('.chat-start-grid a').first().waitFor();assert.equal(await page.locator('.chat-start-grid a').count(),4);assert.equal(await page.locator('.chat-start-grid a .app-card-icon svg').count(),4);assert.equal(await page.locator('.app-brand-mark svg').count(),1);assert.equal(await page.locator('.chat-start-grid a').first().getAttribute('href'),'/workspace-assets#agents');assert.equal(await page.locator('.app-nav a[aria-current=page]').innerText(),'AI Chat');assert.equal(await page.locator('.app-brand').innerText(),'MCP Foundry');assert.equal(await page.locator('#attach-file').isVisible(),true);assert.equal(await page.locator('.chat-top-actions .fd-controls').count(),1);await page.locator('#sidebar-toggle').click();assert.equal(await page.locator('#chat-sidebar').isVisible(),false);await page.locator('#sidebar-toggle').click();assert.equal(await page.locator('#chat-sidebar').isVisible(),true);
 await page.locator('#compose-settings > summary').click();await page.locator('#provider-settings > summary').click();assert.equal(await page.locator('#provider-settings').evaluate(el=>el.open),true);await page.locator('#provider-settings > summary').click();
 await page.locator('#tool-source').selectOption('public');assert.equal(await page.locator('#tool-consent').isVisible(),true);await page.locator('#tool-source').selectOption('none');assert.equal(await page.locator('#tool-consent').isVisible(),false);
 await page.goto(base+'/workspace-assets');await page.waitForSelector('#new-project');await page.locator('#signin').waitFor({state:'visible'});assert.equal(await page.locator('#new-project').isDisabled(),true);assert.equal(await page.locator('#new-agent').isDisabled(),true);assert.equal(await page.locator('#project-form').isVisible(),false);assert.equal(await page.locator('#agent-form').isVisible(),false);assert.equal(await page.locator('.asset-top-actions .fd-controls').count(),1);
 const parsed=await page.evaluate(async data=>{const {importKnowledgeFile}=await import('/knowledge-import.mjs');const from=(name,base64)=>new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],name);const pdf=await importKnowledgeFile(from('fixture.pdf',data.pdf));const docx=await importKnowledgeFile(from('fixture.docx',data.docx));return {pdf,docx}},{pdf:pdfFixture().toString('base64'),docx:docxFixture().toString('base64')});
 assert.match(parsed.pdf.text,/Foundry procurement reference/);assert.match(parsed.docx.text,/Foundry project document/);assert.equal(parsed.pdf.truncated,false);assert.equal(parsed.docx.truncated,false);console.log('LOCAL_PDF_DOCX_TEXT_EXTRACTION_PASS');
 await page.goto(base+'/workflows');await page.locator('#signin').waitFor({state:'visible'});assert.equal(await page.locator('#new-workflow').isDisabled(),true);assert.equal(await page.locator('#run').isDisabled(),true);assert.equal(await page.locator('.wf-top-actions .fd-controls').count(),1);
 await page.goto(base+'/commerce#source-readiness');await page.locator('#readiness-type').selectOption('public');await page.locator('#readiness-snippet').fill('const options = { expiring: false };');await page.locator('#readiness-run').click();await page.locator('#readiness-results').getByText(/NON EXPIRING SETTING/).waitFor();assert.ok(await page.locator('#readiness-export').isEnabled());assert.match(await page.locator('#readiness-message').innerText(),/not uploaded/);await page.goto(base+'/');
 assert.equal(await page.locator('.fd-entry-link').count(),3);assert.equal(await page.locator('.fd-entry-link[href="/marketplace"]').count(),1);assert.equal(await page.locator('.fd-entry-link[href="#studio"]').count(),1);assert.equal(await page.locator('.fd-preview-action a').getAttribute('href'),'/?starter=world_bank_countries#studio');
 await page.goto(base+'/explore');assert.equal(await page.locator('.frontier-mast h1').innerText(),'The infrastructure for\nconnected AI.');assert.equal(await page.locator('.frontier-stage').isVisible(),true);assert.equal(await page.locator('.frontier-primary').getAttribute('href'),'/#studio');await page.locator('[data-wb-tab=result]').click();assert.match(await page.locator('#wb-code-content').innerText(),/Example shape/);await page.locator('[data-frontier-probe]').click();await page.waitForFunction(()=>!document.querySelector('[data-frontier-probe]').disabled);assert.match(await page.locator('[data-frontier-output]').innerText(),/http|could not be reached/);assert.equal(await page.locator('.explore-section').count(),4);assert.equal(await page.locator('.explore-card[href="/workflows"]').count(),1);await page.goto(base+'/marketplace?kind=connection&catalog=Google');await page.locator('#curated-query').waitFor();assert.equal(await page.locator('#curated-query').inputValue(),'Google');assert.equal(await page.locator('[data-curated-filter=connection]').getAttribute('aria-pressed'),'true');await page.locator('#curated-reset').click();assert.equal(await page.locator('#curated-query').inputValue(),'');assert.equal(new URL(page.url()).searchParams.has('catalog'),false);
 await page.goto(base+'/marketplace');assert.equal(await page.locator('html').getAttribute('data-foundry-theme'),'light');await page.waitForSelector('#market-sort');await page.locator('#market-sort').selectOption('name');await page.locator('#market-clear').click();assert.equal(await page.locator('#market-sort').inputValue(),'default');
 await page.locator('[data-curated-filter=connection]').click();assert.equal(await page.locator('.fd-curated-grid .integration-card[data-curated-kind=connection]:visible').count(),2);assert.equal(await page.locator('.fd-curated-grid .integration-card[data-curated-kind=external]:visible').count(),0);
 await page.locator('#curated-query').fill('Google Workspace');assert.equal(await page.locator('.fd-curated-grid .integration-card:visible').count(),1);await page.locator('#curated-query').fill('no-match-qa-7291');assert.equal(await page.locator('.fd-curated-grid .integration-card:visible').count(),0);assert.match(await page.locator('#curated-count').innerText(),/No matching/);await page.locator('#curated-query').fill('');await page.locator('[data-curated-filter=all]').click();
 for(const mode of ['light','dark']){
  await page.evaluate(m=>{localStorage.setItem('foundry-theme-v4',m);localStorage.setItem('foundry-workspace-theme',m)},mode);
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
    try{
     const response=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:20000});assert.equal(response.status(),200);
     await page.waitForSelector('.fd-dialog',{state:'attached',timeout:8000});
     const a=await page.evaluate(()=>{
      const rgb=c=>(c.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=c=>rgb(c).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
      const bg=e=>{for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent')return c}return getComputedStyle(document.body).backgroundColor};
      const ratio=e=>{const a=lum(getComputedStyle(e).color),b=lum(bg(e));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
      const h=[...document.querySelectorAll('main h1,main h2')].find(e=>e.getClientRects().length);const buttons=[...document.querySelectorAll('.fd-icon-button')].filter(e=>e.getClientRects().length&&e.offsetWidth);
      return {mode:document.documentElement.dataset.foundryTheme,body:lum(getComputedStyle(document.body).backgroundColor),scroll:document.documentElement.scrollWidth,viewport:innerWidth,heading:h?ratio(h):null,controls:buttons.map(ratio)};
     });
     assert.equal(a.mode,mode);assert.ok(mode==='light'?a.body>.65&&a.body<.9:a.body>.005&&a.body<.12,'canvas '+JSON.stringify(a));
     assert.ok(a.scroll<=a.viewport+3,'overflow '+JSON.stringify(a));
     if(a.heading!==null)assert.ok(a.heading>=4.5,'heading contrast '+JSON.stringify(a));
     for(const ratio of a.controls)assert.ok(ratio>=4.5,'shell contrast '+JSON.stringify(a));
     records.push({route,mode,width,status:'pass'});
     if(['/','/marketplace','/developers','/commerce','/judgeme.html','/account.html','/google-workspace','/workspace','/chat','/workspace-assets','/workflows','/explore'].includes(route))await page.screenshot({path:'artifacts/platform-'+mode+'-'+width+'-'+(route.slice(1).replace(/[^a-z0-9-]/gi,'-')||'home')+'.png',animations:'disabled'});
    }catch(e){issues.push({route,mode,width,error:String(e.message).slice(0,600)})}
   }
  }
 }
 console.log('PLATFORM_DESIGN_QA '+JSON.stringify({mode:server?'static_source_visual_only':'live_production',passed:records.length,expected:routes.length*4,issues}));
 assert.equal(issues.length,0,JSON.stringify(issues));
}finally{await browser.close();if(server)await new Promise(r=>server.close(r))}
