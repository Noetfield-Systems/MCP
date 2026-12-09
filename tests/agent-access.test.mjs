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
 for(const n of ['list_my_servers','get_server_usage','test_readonly_tool','inspect_owned_server','get_mcp_doctor_report'])assert.equal(builderScope(n),'builder:read');
 for(const n of ['create_server','add_readonly_tool','import_openapi','publish_server','run_mcp_verification_checks'])assert.equal(builderScope(n),'builder:write');
 assert.throws(()=>builderScope('unknown'),/UNCLASSIFIED/);
});
test('external MCP exposes the shared owner-scoped Doctor and bounded Verification tools',()=>{
 const mcp=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');
 assert.match(mcp,/scoped\('get_mcp_doctor_report'/);
 assert.match(mcp,/scoped\('run_mcp_verification_checks'/);
 assert.match(mcp,/clientLabelSource:'caller_asserted'/);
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

test('Studio revocation renders the actual persisted UUID, not a literal interpolation',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const render=js.match(/async function loadKeys\(\)\{[^\n]+/)[0];
 const body=render.slice(render.indexOf('$(\'#key-list\').innerHTML=')+'$(\'#key-list\').innerHTML='.length,-2);
 const id='2a38eeff-8548-4786-a68b-285017e216d3';
 const html=Function('x','esc','keyStatus','return '+body)({keys:[{id,label:'test',prefix:'fdy_x',scopes:['managed:invoke']}]},String,()=> 'Active');
 assert.ok(html.includes('data-revoke="'+id+'"'));assert.ok(!html.includes('$'+'{esc(k.id)}'));
});

test('Studio provides dedicated HEAD-AGENT scope and non-secret authenticated owner identifier',()=>{const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');assert.ok(html.includes('value="head-agent"'));assert.ok(html.includes('id="head-agent-owner-id"'));assert.ok(js.includes("'head-agent':['head-agent:rehearsal']"));assert.ok(js.includes("owner.textContent=state.user?.id||''"));});

test('explicit publication revocation and all managed operation grants retain resource scope',()=>{
 const id='2a38eeff-8548-4786-a68b-285017e216d3';
 const scopes=['studio:server:unpublish:'+id,'managed:write:'+id+':replace_record','managed:write:'+id+':remove_publication'];
 assert.deepEqual(keyGrant({scopes}).scopes,scopes);
 assert.throws(()=>keyGrant({scopes:['studio:server:delete:'+id]}),/INVALID_KEY_SCOPES/);
 const server=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.ok(server.includes("method IN ('POST','PUT','PATCH','DELETE')"));
 assert.ok(server.includes("serverResourceAuth('unpublish'),unpublishServer"));
 const workflow=readFileSync(new URL('../src/workflow-write.mjs',import.meta.url),'utf8');
 assert.ok(workflow.includes("t.method IN ('POST','PUT','PATCH','DELETE')"));
});

test('Model API and Developer key presets grant only the documented scopes',()=>{
 assert.deepEqual(keyGrant({scopes:['model:invoke']}).scopes,['model:invoke']);
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.ok(html.includes('value="model"'));
 assert.ok(html.includes('value="developer"'));
 assert.ok(js.includes("model:['model:invoke']"));
 assert.ok(js.includes("developer:['builder:read','managed:invoke','model:invoke']"));
});
