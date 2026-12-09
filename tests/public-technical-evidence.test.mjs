import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STARTER_TEMPLATES} from '../src/templates.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('public product identity is unambiguous and machine-readable',()=>{
 const home=read('public/index.html');
 const docs=read('public/developers.html');
 const manifest=JSON.parse(read('server.json'));
 assert.match(home,/<title>Noetfield MCP Foundry/);
 assert.match(home,/<meta property="og:site_name" content="Noetfield MCP Foundry">/);
 assert.match(home,/<div class="frontier-kicker"><span><\/span> NOETFIELD SYSTEMS/);
 assert.match(home,/<script type="application\/ld\+json">[\s\S]*?"@type":"SoftwareApplication"[\s\S]*?"alternateName":"MCP Foundry"/);
 assert.match(docs,/<title>Noetfield MCP Foundry/);
 assert.match(docs,/NOETFIELD SYSTEMS · OFFICIAL REGISTRY LISTED/);
 assert.equal(manifest.version,'0.2.0');
 assert.match(home,/registry\.modelcontextprotocol\.io\/v0\.1\/servers\//);
 assert.match(docs,/\/v0\.1\//);
 assert.match(docs,/Registry API route, not the Foundry server version/);
});

test('developer quickstart examples resolve to actual source-backed starter definitions',()=>{
 const docs=read('public/developers.html');
 const starters=new Map(STARTER_TEMPLATES.map(x=>[x.name,x]));
 for(const name of ['World Bank Country Facts','GitHub Repository Reader','npm Package Intelligence','Hacker News Headlines']){
   assert.ok(starters.has(name),'documented starter exists in the live catalog: '+name);
 }
 assert.match(docs,/current source-backed starter in Studio/);
 assert.match(docs,/The live catalog contains additional public API starters/);
});

test('production evidence documentation points to existing acceptance workflows and tools',()=>{
 const docs=read('public/developers.html');
 for(const path of ['/actions/workflows/live-acceptance.yml','/actions/workflows/live-browser.yml','href="/doctor"','href="/lab"','href="/passport"'])assert.ok(docs.includes(path),path);
 for(const marker of ['tools/list','search_servers','foundry-current-release-world-bank-acceptance','durable execution and Verification Lab receipts','not a customer or independent desktop-host certification'])assert.ok(docs.includes(marker),marker);
});

test('managed-write documentation distinguishes bounded writes from arbitrary URL execution',()=>{
 const home=read('public/index.html');
 const docs=read('public/developers.html');
 for(const content of [home,docs]){
   assert.match(content,/OpenAPI import is GET-only/);
   assert.match(content,/(scoped authorization|explicit scopes)/);
   assert.match(content,/readback/);
   assert.match(content,/arbitrary URL construction is unsupported/);
 }
});
