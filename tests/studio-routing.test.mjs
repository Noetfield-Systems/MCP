import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {renderStudioPage,studioRoutes} from '../src/studio-page.mjs';
import {productReturn} from '../public/return-target.mjs';
const home=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('dedicated Studio document retains canonical controls without marketing or checkout forms',()=>{
 const doc=renderStudioPage(home);
 for(const id of ['studio','studio-auth','studio-app','new-server','panel-keys','panel-billing','key-reveal','nav-login','toast'])assert.equal([...doc.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
 for(const id of ['home','catalog','pricing','pilot-form','questions'])assert.ok(!doc.includes('id="'+id+'"'),id);
 assert.ok(doc.includes('/app.js?'));assert.ok(doc.includes('noindex'));assert.deepEqual(studioRoutes,['/studio','/studio/new','/studio/keys','/studio/billing']);
});
test('identity continuation preserves approved Studio and workspace destinations only',()=>{
 for(const path of studioRoutes)assert.equal(productReturn(path),path);
 assert.equal(productReturn('/studio?server=12345678-1234-1234-1234-123456789abc&next=//evil.test'),'/studio?server=12345678-1234-1234-1234-123456789abc');
 assert.equal(productReturn('/studio?server=bad&starter=github_repository'),'/studio?starter=github_repository');
 assert.equal(productReturn('/workspace#billing'),'/workspace#billing');assert.equal(productReturn('/workspace-assets#knowledge'),'/workspace-assets#knowledge');
 for(const path of ['//evil.test','https://evil.test','/api/keys','/studio/unknown','/\\evil.test'])assert.equal(productReturn(path),'/#studio');
 assert.equal(productReturn('/workspace#bad'),'/workspace');
});
