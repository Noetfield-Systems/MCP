import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {qualifyExistingRelease} from '../scripts/authorized-live-acceptance.mjs';
const expected='a'.repeat(40),base={event:'workflow_dispatch',ref:'refs/heads/main',confirmed:true,expected,current:expected};
test('default, stale source, non-main and denied owner gate never touch runtime',async()=>{
 for(const patch of [{event:'push'},{event:'schedule'},{ref:'refs/heads/review'},{confirmed:false},{expected:undefined},{current:'b'.repeat(40)}]){
  let calls=0;await assert.rejects(qualifyExistingRelease({...base,...patch,fetcher:async()=>{calls++;throw Error('unexpected')}}),/REQUIRES_EXACT_OWNER_REQUEST/);assert.equal(calls,0)
 }
});
test('exact canonical status before health, no retries or redirects and no permit issuance',async()=>{
 const paths=[];const r=await qualifyExistingRelease({...base,fetcher:async(url,opts)=>{const u=new URL(url);assert.equal(u.hostname,'mcp.noetfield.com');assert.equal(opts.redirect,'error');paths.push(u.pathname);return Response.json(u.pathname==='/api/status'?{deployment:{git_sha:expected}}:{ok:true})}});assert.deepEqual(paths,['/api/status','/healthz']);assert.equal(r.provider_execution_authorized,false);
 for(const data of [{deployment:{git_sha:'b'.repeat(40)}},{error:true}]){let count=0;await assert.rejects(qualifyExistingRelease({...base,fetcher:async()=>{count++;return Response.json(data)}}),/SHA_MISMATCH/);assert.equal(count,1)}
});
test('each main-push effectful live workflow requires existing dispatch and shared preflight',()=>{
 for(const name of ['live-acceptance.yml','live-browser.yml','live-expansion.yml','live-market-starters.yml','customer-workflow-qualification.yml']){
  const src=readFileSync(new URL('../.github/workflows/'+name,import.meta.url),'utf8');assert.ok(!/^  push:/m.test(src));assert.match(src,/workflow_dispatch:/);assert.match(src,/confirm_existing_production_acceptance:/);assert.match(src,/node scripts\/authorized-live-acceptance.mjs/);
  let jobs=src.slice(src.indexOf('jobs:\n')).match(/^  [a-z][a-z0-9-]*:\n/gm);assert.equal((src.match(/^    needs: authorized-existing-release$/gm)||[]).length,jobs.length-1);
 }
 const platform=readFileSync(new URL('../.github/workflows/platform-design.yml',import.meta.url),'utf8');assert.match(platform,/pull_request:/);assert.match(platform,/push:/);assert.match(platform,/Source visual and interaction QA/);assert.match(platform,/if: github.event_name == 'workflow_dispatch' && inputs.confirm_existing_production_acceptance == true/);assert.match(platform,/node scripts\/authorized-live-acceptance.mjs/);
 const release=readFileSync(new URL('../.github/workflows/public-release.yml',import.meta.url),'utf8');assert.match(release,/workflow_run.event == 'workflow_dispatch'/);
});
