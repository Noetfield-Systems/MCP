import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const routeNames=['index','solutions','web3','collaborate','marketplace','connect','developers','team','oauth','operator','order','privacy'];
const html=name=>readFileSync(new URL('../public/'+name+'.html',import.meta.url),'utf8');
const linkLabels=['Product','Marketplace','Solutions','Business','Developers','Partners'];
test('canonical 12-page premium design shell is consistent and retains product routes',()=>{
 const originalNavigation=['/explore','/marketplace','/solutions','/commerce','/developers','/collaborate'];
 for(const name of routeNames){
   const doc=html(name);
   const nav=doc.match(/<nav aria-label="Primary navigation" id="primary-nav">([\s\S]*?)<\/nav>/);
   assert.ok(nav,name+' shared canonical main navigation');
   const links=[...nav[1].matchAll(/<a href="([^"]+)"(?: aria-current="page")?>([^<]+)<\/a>/g)];
   assert.deepEqual(links.map(x=>x[2]),linkLabels,name+' same ordered information architecture');
   const hrefs=links.map(x=>x[1]);
   assert.deepEqual(hrefs,originalNavigation,name+' same canonical destinations');
   assert.equal((doc.match(/<header class="nav foundry-nav">/g)||[]).length,1,name+' one standard header');
   assert.equal((doc.match(/<footer class="foundry-footer">/g)||[]).length,1,name+' one standard footer');
   assert.ok(doc.includes('href="/ui-system.css?v=74"'),name+' loads final shared theme');
   assert.ok(/href="\/foundry-shell\.css\?v=(16|18)"/.test(doc)&&/src="\/foundry-shell\.js\?v=(16|18)"/.test(doc),name+' loads the actual V4 common shell');
   assert.ok(doc.includes('<main id="main"'),name+' has skip-link landmark');
   assert.ok(doc.includes('aria-controls="primary-nav" aria-expanded="false"'),name+' accessible mobile nav');
   assert.ok(doc.includes('href="/privacy"'),name+' visible privacy destination');
   assert.ok(doc.includes('/#quickstart'),name+' real fixed-scope commercial handoff');
   if(name==='index')assert.ok(doc.includes('id="nav-login"'), 'homepage auth integration preserved');
   else assert.ok(doc.includes('src="/site-shell.js?v=20261118-b"'),name+' dedicated secondary navigation logic');
 }
});
test('canonical design system establishes responsive layout, keyboard and reduced-motion accessibility',()=>{
 const css=readFileSync(new URL('../public/ui-system.css',import.meta.url),'utf8');
 assert.match(css,/\.foundry-nav\s+#primary-nav/);
 assert.match(css,/\.foundry-footer-links/);
 assert.match(css,/@media\(max-width:1040px\)/);
 assert.match(css,/@media\(max-width:440px\)/);
 assert.match(css,/:focus-visible/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 const js=readFileSync(new URL('../public/site-shell.js',import.meta.url),'utf8');
 assert.match(js,/Escape/);
 assert.match(js,/aria-expanded/);
 assert.match(js,/aria-current/);
});

test('approved graphite product preview is installed without replacing live Studio',()=>{
 const home=html('index');
 assert.ok(home.includes('Integration engineering<br><em>for AI agents.</em>'));
 assert.ok(home.includes('class="preview-shell"'));
 assert.ok(home.includes('id="wb-code-content"'));
 assert.match(home,/src="\/preview-workbench\.js(?:\?v=\d+)?"/);
 for(const id of ['id="auth-form"','id="studio-app"','id="catalog-search"','id="hero-gateway"'])
   assert.ok(home.includes(id), 'original functional hook '+id);
 const script=readFileSync(new URL('../public/preview-workbench.js',import.meta.url),'utf8');
 assert.ok(script.includes('data-wb-tab'));
 const css=readFileSync(new URL('../public/ui-system.css',import.meta.url),'utf8');
 for(const token of ['#14181d','#81b4ff','.preview-shell','.growth-hero','.docs-layout','.market-list','.workspace-shell'])
   assert.ok(css.includes(token),'shared approved design: '+token);
});

test('V3 sales offer keeps real Quickstart checkout and labels new Launch as quoted',()=>{
 const home=html('index');
 assert.ok(home.includes('id="quickstart"'),'original CA$199 checkout retained');
 assert.ok(home.includes('https://buy.stripe.com/5kQ7sMaLm81SeWSfPu1Nu0j'),'existing live hosted checkout link retained');
 assert.ok(home.includes('id="agent-launch"'),'new scoped offer discoverable');
 assert.ok(home.includes('From CA$799'),'price is an explicitly experimental starting quote');
 assert.ok(home.includes('individually scoped'),'must not pretend instant checkout is configured');
 assert.ok(home.includes('id="pilot-form"'),'existing persistent consent-based buyer enquiry remains intact');
 assert.ok(home.includes('id="build-from-ai"'),'existing native MCP Builder explained');
 assert.ok(home.includes('/developers#native'),'native Builder leads to working docs');
 assert.ok(html('solutions').includes('/#agent-launch'),'API owners can reach the Launch offer');
});
test('customer docs install is visible on /connect and remains a separate public-only widget',()=>{
 const connect=html('connect');
 for(const id of ['id="client-host"','id="client-slug"','id="client-private"','id="docs-install-panel"','id="docs-embed-code"','id="docs-embed-copy"'])assert.ok(connect.includes(id),id);
 const script=readFileSync(new URL('../public/connect.js',import.meta.url),'utf8');
 assert.match(script,/generateDocsInstallLink/);
 assert.match(script,/docs-embed-copy/);
 assert.match(script,/disabled=true/);
});


test('curated catalog keeps provider statuses separate from community listings',()=>{
 const home=html('index'), market=html('marketplace');
 assert.ok(home.includes('id="integrations"'));
 assert.ok(home.includes('href="/judgeme.html"'));
 assert.ok(market.includes('id="curated-starters"'));
 assert.ok(market.includes('id="market-list"'));
 assert.ok(market.includes('External integration'));
 const script=readFileSync(new URL('../public/marketplace.js',import.meta.url),'utf8');
 assert.ok(script.includes("api('/api/templates')"));
 assert.ok(script.includes("encodeURIComponent(t.id)"));
});

test('public discovery reaches all four audiences and actual application routes',()=>{const explore=html('explore');for(const id of ['personal','business','teams','developers'])assert.ok(explore.includes('id="'+id+'"'));for(const p of ['/chat','/workflows','/marketplace','/workspace-assets#agents','/team'])assert.ok(explore.includes('href="'+p+'"'));for(const name of ['index','marketplace','team','solutions'])assert.ok(html(name).includes('href="/chat"'));for(const name of ['marketplace','team','chat','workflows','workspace-assets','workspace'])assert.ok(html(name).includes('/unified-workspace.js'));});

test('flagship hero retains both product entry points and honest live probe',()=>{for(const name of ['index','explore']){const doc=html(name);assert.ok(doc.includes('Integration engineering<br><em>for AI agents.</em>'));assert.ok(doc.includes('data-frontier-probe'));assert.ok(doc.includes('Workbench example · Live health probe'));assert.ok(doc.includes('/frontier-hero.css'));assert.ok(doc.includes('href="/chat"'));assert.ok(doc.includes('href="/developers"'));}const script=readFileSync(new URL('../public/frontier-hero.js',import.meta.url),'utf8');assert.match(script,/fetch\('\/healthz'/);assert.match(script,/r\.ok&&data\.ok===true/)});

test('homepage exposes the exact paid Quickstart without obscuring scope',()=>{
 const home=html('index');
 assert.match(home,/href="\/#quickstart">Buy CA\$199 Quickstart/);
 assert.ok(home.includes('Public API Quickstart'));
 assert.ok(home.includes('one supported publicly reachable HTTPS API'));
});
test('frontier public design covers entire discovery journey and local brand marks',()=>{for(const name of ['index','explore']){const doc=html(name);assert.ok(doc.includes('class="pq-brand-grid"'));assert.ok(doc.includes('class="pq-bento"'));for(const id of ['google','github','shopify','gmail','googlecalendar','googledrive','npm','pypi']){assert.ok(doc.includes('/brand-icons/'+id+'.svg'));assert.match(readFileSync(new URL('../public/brand-icons/'+id+'.svg',import.meta.url),'utf8'),/<svg/);}}const home=html('index');assert.equal((home.match(/class="pq-evidence-visual /g)||[]).length,3);const server=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');assert.match(server,/req\.query\.view==='discover'/);assert.match(server,/conformance-%@foundry\.invalid/);assert.match(server,/PARTITION BY lower\(trim\(name\)\)/);assert.match(server,/variant_count/);assert.ok(html('marketplace').includes('Custom implementation')||html('marketplace').includes('CUSTOM IMPLEMENTATION'));});

test('flagship starter explorer opens real starter destinations',()=>{for(const n of ['index','explore']){const h=html(n);for(const id of ['world_bank_countries','github_repository','npm_package'])assert.ok(h.includes('data-wb-source="'+id+'"'));assert.ok(h.includes('id="wb-open-starter"'))}});

test('reference design is implemented with real controls rather than screenshot backgrounds',()=>{for(const name of ['index','explore','marketplace','signin','workspace','chat','workflows','workspace-assets'])assert.ok(html(name).includes('/frontier-reference.css'));const home=html('index');assert.ok(home.includes('data-fr-preview-tab="result"'));assert.ok(home.includes('class="fr-cta-steps"'));assert.ok(home.includes('class="fr-directory-collection"'));const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');assert.ok(app.includes('fr-studio-grid'));assert.ok(app.includes('data-fr-tool'));assert.ok(html('marketplace').includes('data-fr-view="list"'));});

test('reference fidelity uses licensed fonts and native interactive console surfaces',()=>{const css=readFileSync(new URL('../public/frontier-reference.css',import.meta.url),'utf8');assert.ok(css.includes("font-family:Foundry Geist"));assert.ok(readFileSync(new URL('../public/fonts/geist-variable.ttf',import.meta.url)).length>10000);assert.ok(readFileSync(new URL('../public/fonts/geist-mono-variable.ttf',import.meta.url)).length>10000);assert.match(readFileSync(new URL('../public/fonts/OFL-Geist.txt',import.meta.url),'utf8'),/SIL OPEN FONT LICENSE/i);const home=html('index');for(const token of ['fr-celestial','fr-unified-console','fr-preview-graph','fr-preview-test','fr-security-note','fr-cta-orbit'])assert.ok(home.includes(token),token);const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');assert.equal((app.match(/id="test-form"/g)||[]).length,1);assert.ok(app.includes('fr-studio-runner'));assert.ok(app.includes('fr-live-tool-code'));assert.ok(html('marketplace').includes('fr-feature-collection'));});

test('workspace frontier system spans chat, assets, workflow, operations, account and connections',()=>{for(const n of ['chat','workspace-assets','workflows','workspace','account','google-workspace'])assert.ok(html(n).includes('/frontier-workspace-system.css'),n);const c=html('chat');assert.equal((c.match(/class="fr-ai-emblem"/g)||[]).length,2);assert.equal((c.match(/id="composer"/g)||[]).length,1);assert.ok(html('workflows').includes('class="fr-flow-grid"'));assert.ok(html('workspace-assets').includes('id="knowledge-intro"'));const nav=readFileSync(new URL('../public/unified-workspace.js',import.meta.url),'utf8');assert.ok(nav.includes('/workspace-assets#knowledge'));assert.ok(nav.includes('/?studio=1#studio'));});
