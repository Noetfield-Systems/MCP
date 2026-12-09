import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileIntegration} from '../src/plugin-kit/integration-kit.mjs';
const d=JSON.parse(readFileSync(new URL('../src/plugin-kit/capability.json',import.meta.url)));
test('deployed kit is deterministic, CSP-compatible and exposes the real first operation',()=>{
 const files=compileIntegration(d);
 assert.deepEqual(files,compileIntegration(d));
 assert.match(files['connect.html'],/src="connect.js"/);
 assert.doesNotMatch(files['connect.html'],/<script>/);
 assert.equal(new URL(d.product.homepage).origin,'https://mcp.noetfield.com');
 for(const url of [d.product.connect,d.product.privacy,d.product.support,d.mcp.url,d.mcp.authentication.issue,d.mcp.authentication.revoke]) assert.equal(new URL(url).origin,new URL(d.product.homepage).origin);
 assert.equal(d.first_operation,'get_commercial_offers');
 assert.ok(JSON.parse(files['openapi.json']).paths['/api/agent-commerce']);
 assert.equal(JSON.parse(files['discovery-manifest.json']).mcp.authentication.required_scope,'builder:read');
 const server=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.match(server,/Object\.hasOwn\(pluginKit,file\)/);
});
