import test from 'node:test';import assert from 'node:assert/strict';
import {catalogObservations,inspectMcp,inspectionRemedies} from '../src/mcp-inspection.mjs';
test('inspection counts all advertised tools, including incompatible and non-read tools',async()=>{
 const catalog=[{name:'read',description:'',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']},annotations:{readOnlyHint:true}},{name:'write',description:'',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']},annotations:{readOnlyHint:false}}];
 let closed=false;const r=await inspectMcp('https://example.com/mcp',{open:async(u,t,s,o)=>{assert.equal(o.inspectOnly,true);return {catalog,negotiation:{requested:'2025-11-25',negotiated:'2025-06-18'},close:async()=>{closed=true}}}});
 assert.equal(r.metrics.tool_count,2);assert.equal(r.metrics.foundry_compatible_read_candidates,1);assert.equal(r.metrics.missing_descriptions,2);assert.deepEqual(r.metrics.identical_description_and_schema_groups,[2]);assert.equal(r.execution,'not_performed');assert.equal(r.independent_certification,false);assert.equal(closed,true);assert.ok(inspectionRemedies(r).length>=2);
});
test('access-required observations do not imply defects',async()=>{
 const r=await inspectMcp('https://example.com/mcp',{open:async()=>{throw Error('HTTP 401')}});
 assert.equal(r.error_code,'AUTHENTICATION_OR_ACCESS_REQUIRED');assert.equal(r.metrics,null);assert.match(inspectionRemedies(r)[0],/not a defect/);
});
