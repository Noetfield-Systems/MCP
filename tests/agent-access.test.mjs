import test from 'node:test';
import assert from 'node:assert/strict';
import {allows,keyGrant,builderScope,bearerValue} from '../src/agent-access.mjs';
test('legacy compatible, scoped grants explicit and expiring',()=>{
 assert.deepEqual(keyGrant({}),{scopes:null,expiresIn:null});
 assert.deepEqual(keyGrant({scopes:['builder:read','builder:read']}),{scopes:['builder:read'],expiresIn:604800});
 for(const scopes of [[],['admin'],null])assert.throws(()=>keyGrant({scopes}),/INVALID_KEY_SCOPES/);
 for(const n of [0,2592001,1.5])assert.throws(()=>keyGrant({scopes:['builder:read'],expires_in_seconds:n}),/INVALID_KEY_EXPIRY/);
 assert.equal(allows(null,'builder:read'),false);assert.equal(allows({scopes:null},'builder:write'),true);
 assert.equal(allows({scopes:['builder:read']},'builder:write'),false);
 assert.equal(allows({scopes:['managed:invoke']},'judgeme:invoke'),false);
});
test('all native builder operations explicitly classified',()=>{
 for(const n of ['create_server','add_readonly_tool','import_openapi','publish_server'])assert.equal(builderScope(n),'builder:write');
 for(const n of ['list_my_servers','get_server_usage','test_readonly_tool'])assert.equal(builderScope(n),'builder:read');
 assert.throws(()=>builderScope('unknown'),/UNCLASSIFIED/);
});
test('bearer parsing',()=>{
 assert.equal(bearerValue('Bearer fdy_example-12_3'),'fdy_example-12_3');
 for(const v of [undefined,'','Basic fdy_abc','fdy_abc','Bearer fdy_abc extra','Bearer fdy_'])assert.equal(bearerValue(v),null);
});

import {readFileSync} from 'node:fs';
test('Studio grants explicit scopes and expiry without creating legacy unrestricted keys',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const id of ['key-scope','key-expiry','create-key'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(html,/<option value="read">Builder read and test/);
 assert.match(js,/label:\$\('#key-label'\)\.value,scopes,expires_in_seconds/);
 assert.match(js,/clearKeyReveal\(\)/);
});
