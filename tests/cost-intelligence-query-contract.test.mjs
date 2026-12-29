import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {specTools,toolUrl} from '../src/security.mjs';

// Exact owner contract: COST-INTELLIGENCE main 85f03da247506dd7a6bffaec0a8029a5efa93840
// integrations/foundry/execution-cost-query.openapi.json; Git blob 34524f2671d74285038f033611b07e2628de7ba8.
// Only the existing protected GET route; this test never connects to an endpoint.
test('Cost Intelligence exact source contract imports as one owner-scoped GET tool',()=>{
 const bytes=readFileSync(new URL('./fixtures/cost-intelligence-execution-cost-query.openapi.json',import.meta.url));
 const sha=createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
 assert.equal(sha,'34524f2671d74285038f033611b07e2628de7ba8');
 const doc=JSON.parse(bytes.toString('utf8'));
 const tools=specTools(doc,'https://api.example.com/');
 assert.equal(tools.length,1);
 const tool=tools[0];
 assert.equal(tool.method,'GET');
 assert.equal(tool.name,'get_execution_costs');
 assert.equal(tool.params.length,13);
 assert.equal(tool.params.find(p=>p.name==='owner_repo').required,true);
 assert.throws(()=>toolUrl(tool,{}));
 const url=new URL(toolUrl(tool,{owner_repo:'Noetfield-Systems/NOETFIELD-RUNTIME',mission_id:'mission-1',spec_id:'spec-1',role_id:'role-1',limit:2}));
 assert.equal(url.origin,'https://api.example.com');
 assert.equal(url.pathname,'/v1/execution-costs');
 assert.equal(url.searchParams.get('owner_repo'),'Noetfield-Systems/NOETFIELD-RUNTIME');
 assert.equal(url.searchParams.get('mission_id'),'mission-1');
 assert.equal(url.searchParams.get('spec_id'),'spec-1');
 assert.equal(url.searchParams.get('role_id'),'role-1');
 assert.equal(url.searchParams.get('limit'),'2');
 assert.throws(()=>specTools(doc,'http://api.example.com/'));
});