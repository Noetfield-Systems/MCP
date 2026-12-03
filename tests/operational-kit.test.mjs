import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderOperational} from '../src/plugin-kit/operational-render.mjs';
const d=JSON.parse(readFileSync(new URL('../src/plugin-kit/operational.json',import.meta.url)));
test('hosted operational assets and native effect declaration',()=>{
 const files=renderOperational(d);assert.deepEqual(files,renderOperational(d));
 const m=JSON.parse(files['operational-manifest.json']);
 assert.equal(m.standardRelease.validator,'2.0.1');
 assert.ok(m.operations.some(x=>x.effect==='write'&&x.conformance==='native_only'));
 assert.equal(m.connection.upstreamOAuth.configuration,'not_configured_observed');
 assert.ok(files['opencode-private.json']);
 const s=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.match(s,/app.get\('\/agent-kit\/operational\/:file'/);
 assert.match(s,/app.get\('\/agent-kit\/:file'/);
});
