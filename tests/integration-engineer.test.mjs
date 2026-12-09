import test from 'node:test';
import assert from 'node:assert/strict';
import {planIntegration,previewFingerprint,engineerSelection,selectIntegrationTests} from '../src/integration-engineer.mjs';
const document={openapi:'3.1.0',components:{securitySchemes:{private:{type:'http',scheme:'bearer'}}},paths:{'/records':{get:{operationId:'get_records',summary:'Read records'},post:{operationId:'create_record',requestBody:{content:{'application/json':{schema:{type:'object',properties:{name:{type:'string'}}}}}}}}}};
test('source plan composes existing parser, selection, auth metadata and write candidates without execution',async()=>{
 const p=await planIntegration({baseUrl:'https://api.example.com',document},{resolve:async input=>({document:input.document,origin:'pasted_or_uploaded_document'})});
 assert.equal(p.tools[0].name,'get_records');assert.equal(p.write_candidates[0].method,'POST');assert.equal(p.declared_authentication[0].scheme,'bearer');assert.equal(p.preview_sha256,previewFingerprint(p.tools));assert.equal(p.evidence.execution_verified,false);assert.equal(p.evidence.published,false);
});
test('domain discovery is bounded to three same-host public documents',async()=>{
 const calls=[];const resolve=async ({spec_url})=>{calls.push(spec_url);if(!spec_url.endsWith('/swagger.json'))throw Error('NOT_SPEC');return {document,origin:'public_https_url'}};
 const p=await planIntegration({baseUrl:'https://api.example.com',spec_url:'https://api.example.com'},{resolve});
 assert.equal(calls.length,3);assert.ok(calls.every(v=>new URL(v).origin==='https://api.example.com'));assert.equal(p.source.spec_url,'https://api.example.com/swagger.json');
});
test('source plan rejects credentials, mismatched operation hosts and unsupported documents',async()=>{
 await assert.rejects(planIntegration({baseUrl:'https://api.example.com',spec_url:'https://api.example.com/spec?token=secret'}),/SOURCE_URL_MUST_NOT_CONTAIN_SECRETS/);
 await assert.rejects(planIntegration({baseUrl:'https://api.example.com',document:{...document,paths:{'//other.example.com/data':{get:{operationId:'get_data'}}}}},{resolve:async input=>({document:input.document,origin:'pasted_or_uploaded_document'})}),/SOURCE_OPERATION_HOST_MISMATCH/);
 await assert.rejects(planIntegration({baseUrl:'https://127.0.0.1',document}));
});

test('model selects only discovered operations and cannot invent test inputs or execution claims',async()=>{
 const tools=[{name:'get_record',params:[{name:'id',in:'path',type:'string',required:true}],description:'Read record'},{name:'get_status',params:[],description:'Read status'}];
 const actual={tools,preview_sha256:'source-hash'};
 let calls=0;
 const opts={plan:async()=>actual,generate:async(owner,input)=>{calls++;assert.equal(owner,'owner');assert.equal(input.provider,'managed');assert.ok(!input.user.includes('secret-fixture-value'));return {output:'{"operations":["get_record"]}',generation:{provider:'managed',model:'fixture'}}}};
 const result=await engineerSelection('owner',{goal:'Get record',fixtures:{id:'secret-fixture-value'},source:{},expected_preview_hash:'source-hash'},opts);
 assert.equal(calls,1);assert.deepEqual(result.checks,[{name:'get_record',args:{id:'secret-fixture-value'},ready:true,missing:[],validation:'valid'}]);assert.equal(result.evidence.executed,false);
 assert.equal(selectIntegrationTests({operations:['get_record']},tools,{} )[0].ready,false);
 assert.equal(selectIntegrationTests({operations:['get_record']},tools,{id:3})[0].ready,false);
 assert.throws(()=>selectIntegrationTests({operations:['invented']},tools,{}),/MODEL_SELECTED_UNKNOWN_OPERATION/);
 assert.throws(()=>selectIntegrationTests({operations:['get_status'],executed:true},tools,{}),/MODEL_SELECTION_INVALID/);
 await assert.rejects(engineerSelection('owner',{goal:'Get record',source:{},expected_preview_hash:'changed'},opts),/SOURCE_PLAN_CHANGED_REPREVIEW/);assert.equal(calls,1);
});
