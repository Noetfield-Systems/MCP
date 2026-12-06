import test from 'node:test';
import assert from 'node:assert/strict';
import {STARTER_TEMPLATES,publicTemplates,findTemplate} from '../src/templates.mjs';
import {validatedTarget,toolUrl} from '../src/security.mjs';

test('live-source starter catalog contains only guarded HTTPS GET tools',()=>{
 assert.equal(STARTER_TEMPLATES.length,10);
 const ids=new Set();
 for(const starter of STARTER_TEMPLATES){
   assert.ok(!ids.has(starter.id));ids.add(starter.id);
   assert.ok(starter.tools.length>0);
   for(const tool of starter.tools){
     assert.equal(tool.method,'GET');
     const checked=validatedTarget(tool.url);
     assert.equal(checked.protocol,'https:');
     const rendered=toolUrl(tool,starter.sampleArgs);
     const actual=validatedTarget(rendered);
     assert.ok(!actual.pathname.includes('%7B')&&!actual.pathname.includes('%7D'));
   }
 }
 assert.equal(publicTemplates().length,10);
 assert.equal(findTemplate('nonexistent'),null);
});
test('starter API metadata avoids invented customer evidence',()=>{
 const listing=publicTemplates();
 for(const t of listing){
   assert.equal(typeof t.source,'string');
   assert.equal(typeof t.description,'string');
   assert.ok(!Object.hasOwn(t,'rating'));
   assert.ok(!Object.hasOwn(t,'customers'));
   assert.ok(!Object.hasOwn(t,'revenue'));
 }
});

test('two independent market starters have real source-backed, parameterized tools',()=>{
 const web3=findTemplate('dexscreener_market'),business=findTemplate('world_bank_countries');
 assert.equal(web3.tools.length,2);
 assert.equal(business.tools.length,1);
 assert.equal(web3.tools[0].url,'https://api.dexscreener.com/token-profiles/latest/v1');
 assert.equal(toolUrl(web3.tools[1],web3.sampleArgs),'https://api.dexscreener.com/latest/dex/search?q=SOL%2FUSDC');
 assert.equal(toolUrl(business.tools[0],business.sampleArgs),'https://api.worldbank.org/v2/country/CA?format=json');
 assert.ok(publicTemplates().every(t=>t.tool_count>=1&&!('customers' in t)&&!('revenue' in t)));
});


test('additional starter tools have exact source URLs and sample arguments',()=>{
 const expected={currency_reference:'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD%2CEUR',npm_package:'https://registry.npmjs.org/express/latest',pypi_package:'https://pypi.org/pypi/requests/json',book_catalog:'https://openlibrary.org/search.json?limit=5&isbn=9780140328721'};
 for(const [id,url] of Object.entries(expected)){const starter=findTemplate(id);assert.ok(starter);assert.equal(toolUrl(starter.tools[0],starter.sampleArgs),url);assert.ok(starter.source_url.startsWith('https://'));}
});

test('PAYABLE discovery reuses exact catalog; no payment submission or credential forwarding',()=>{const x=findTemplate('payable_economic_gateway');assert.equal(x.tools.length,1);assert.equal(x.tools[0].method,'GET');assert.equal(toolUrl(x.tools[0],{}),'https://payable.win/v1/services');assert.deepEqual(x.tools[0].params,[]);assert.ok(x.description.includes('never signs or pays'));});
