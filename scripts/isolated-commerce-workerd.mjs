// Actual Workerd and existing SQLite DO binding, explicitly no Container
// binding, no provider credentials or upstream calls. Not a deployed resource.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {commercialOffers} from '../src/agent-commerce.mjs';
const root=process.env.FOUNDRY_WORKERD_ROOT;
if(!root)throw Error('local test-only Miniflare package root required');
const require=createRequire(resolve(root,'package.json'));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {build}=require('esbuild');
const bundle=await build({entryPoints:['cloudflare-runtime.mjs'],bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const options=convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-01-01',cf:false,durableObjects:{FOUNDRY:{className:'FoundryRuntime',useSQLite:true}},bindings:{FOUNDRY_EDGE_ACTIVE:'1'}});
const mf=new Miniflare(options);
try{
 const call=(path,method='GET',ip='203.0.113.10')=>mf.dispatchFetch('https://mcp.noetfield.com'+path,{method,redirect:'manual',headers:{'CF-Connecting-IP':ip}});
 const discovery=await call('/server.json');assert.equal(discovery.status,200);assert.deepEqual(await discovery.json(),JSON.parse(readFileSync('server.json','utf8')));
 const redirect=await call('/.well-known/mcp/server.json');assert.equal(redirect.status,307);assert.equal(redirect.headers.get('Location'),'/server.json');
 const get=await call('/api/agent-commerce');assert.equal(get.status,200);assert.deepEqual(await get.json(),commercialOffers());
 assert.equal(get.headers.get('Content-Type'),'application/json; charset=utf-8');assert.equal(get.headers.get('Cache-Control'),'no-store');
 assert.equal(get.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(get.headers.get('Referrer-Policy'),'strict-origin-when-cross-origin');assert.equal(get.headers.get('X-Frame-Options'),'DENY');
 assert.equal(get.headers.get('Content-Security-Policy'),"default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'none'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'");
assert.equal(get.headers.get('Strict-Transport-Security'),'max-age=31536000; includeSubDomains');
assert.equal(get.headers.get('Cross-Origin-Opener-Policy'),'same-origin');
 assert.equal(get.headers.get('X-Foundry-Runtime'),'cloudflare');
 const head=await call('/api/agent-commerce','HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
 // The DO-to-Worker streamed GET may use chunked transport; HEAD must retain the catalog byte count.
 assert.equal(Number(head.headers.get('Content-Length')),Buffer.byteLength(JSON.stringify(commercialOffers())));
 for(let i=2;i<180;i++){const r=await call('/api/agent-commerce','HEAD');assert.equal(r.status,200);await r.text();}
 const deny=await call('/api/agent-commerce/recommend','POST');assert.equal(deny.status,429);assert.deepEqual(await deny.json(),{error:'RATE_LIMIT'});assert.ok(Number(deny.headers.get('Retry-After'))>0);
 assert.equal((await call('/api/agent-commerce','HEAD')).status,429);
 assert.equal((await call('/api/agent-commerce','GET','203.0.113.11')).status,200);
 assert.equal((await mf.dispatchFetch('https://wrong.example/api/agent-commerce')).status,404);
 const health=await call('/healthz');assert.equal(health.status,503);assert.equal(health.headers.get('X-Foundry-Availability'),'asleep');
 console.log(JSON.stringify({workerd:true,existingDO:true,containerBinding:false,sharedGetHeadPostRateLimit:true,commerceBodyParity:true,registryParity:true,headersParity:true,providerCall:false}));
}finally{await mf.dispose();}
