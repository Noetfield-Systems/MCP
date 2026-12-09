import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('production acceptance compares the deployed commit, not the last commit touching src',()=>{
 const workflow=read('.github/workflows/live-acceptance.yml');
 assert.match(workflow,/git log -1 --format=%H -- src public package\.json package-lock\.json cloudflare-runtime\.mjs/);
 assert.doesNotMatch(workflow,/git log -1 --format=%H -- src(?! public package\.json)/);
 assert.match(workflow,/exact .*deployable-source commit/);
});

test('live multi-tenant acceptance respects reserved fixture exclusion from public discovery',()=>{
 const script=read('scripts/live-expansion.mjs');
 assert.match(script,/reserved fixture is excluded from public directory/);
 assert.match(script,/reserved fixture has no public listing detail/);
 assert.match(script,/owner still sees active published tools until cutover/);
 assert.match(script,/republished reserved fixture remains excluded from public directory/);
 assert.doesNotMatch(script,/real published listing available/);
 assert.doesNotMatch(script,/public listing remains during draft restore/);
});
