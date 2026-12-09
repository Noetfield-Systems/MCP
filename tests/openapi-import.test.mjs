import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseOpenapi,openapiPreview,resolveOpenapiInput,openapiWriteCandidates} from '../src/openapi.mjs';

const sample=readFileSync(new URL('../public/examples/hacker-news.openapi.yaml',import.meta.url),'utf8');
test('YAML public example imports exactly two real read-only GET operations',()=>{
 const parsed=parseOpenapi(sample);
 const preview=openapiPreview(parsed,'https://hacker-news.firebaseio.com');
 assert.equal(preview.found,2);
 assert.deepEqual(preview.tools.map(x=>x.name),['get_latest_item_id','list_top_story_ids']);
 assert.ok(preview.tools.every(x=>x.url.startsWith('https://hacker-news.firebaseio.com/v0/')));
});
test('supports JSON source, object payload and Swagger 2 input',()=>{
 const source={openapi:'3.1.0',paths:{'/books':{get:{operationId:'get_books',summary:'Read books'},post:{operationId:'create_book'}}}};
 assert.equal(openapiPreview(parseOpenapi(JSON.stringify(source)),'https://api.example.com').found,1);
 assert.equal(openapiPreview(parseOpenapi(source),'https://api.example.com').found,1);
 assert.equal(openapiPreview(parseOpenapi('swagger: \"2.0\"\npaths:\n  /status:\n    get:\n      operationId: get_status'),'https://api.example.com').found,1);
});
test('invalid YAML syntax, unsafe YAML aliases and duplicate YAML keys reject',()=>{
 assert.throws(()=>parseOpenapi('openapi: 3.1.0\npaths: [not-an-object]'),/OPENAPI_PATHS_REQUIRED/);
 assert.throws(()=>parseOpenapi('openapi: 3.1.0\npaths: {}\npaths: {}'),/INVALID_OPENAPI_YAML/);
 assert.throws(()=>parseOpenapi('openapi: 3.1.0\npaths: &x {}\nshadow: *x'),/INVALID_OPENAPI_YAML/);
});
test('over-sized specification and non-OpenAPI text fail before storage',()=>{
 assert.throws(()=>parseOpenapi('x'.repeat(262145)),/OPENAPI_DOCUMENT_TOO_LARGE/);
 assert.throws(()=>parseOpenapi('Not a specification'),/INVALID_OPENAPI_YAML|OPENAPI_PATHS_REQUIRED|INVALID_OPENAPI_DOCUMENT/);
 assert.throws(()=>parseOpenapi('{"paths":{}}'),/OPENAPI_VERSION_REQUIRED/);
});
test('preview refuses internal and non-HTTPS hosts',()=>{
 const doc=parseOpenapi(sample);
 for(const url of ['http://example.com','https://localhost','https://127.0.0.1','https://x.internal'])assert.throws(()=>openapiPreview(doc,url));
});
test('source loader accepts file/paste and blocks conflicting remote document inputs',async()=>{
 const x=await resolveOpenapiInput({document_text:sample});
 assert.equal(x.origin,'pasted_or_uploaded_document');
 const p=openapiPreview(x.document,'https://hacker-news.firebaseio.com');
 assert.equal(p.found,2);
 await assert.rejects(()=>resolveOpenapiInput({spec_url:'https://example.com/openapi.yaml',document_text:sample}),/CHOOSE_SPEC_URL_OR_DOCUMENT/);
 await assert.rejects(()=>resolveOpenapiInput({spec_url:'http://localhost/spec.yaml'}));
});

test('write import candidates are opt-in and preserve methods and body schemas',()=>{
 const body={content:{'application/json':{schema:{type:'object',properties:{name:{type:'string'},active:{type:'boolean'}},required:['name']}}}};
 const doc=parseOpenapi({openapi:'3.1.0',paths:{
  '/record':{get:{operationId:'get_record'},post:{operationId:'create_record',requestBody:body},put:{operationId:'replace_record',requestBody:body},patch:{operationId:'update_record',requestBody:body},delete:{operationId:'delete_record'}},
  '/record/{id}':{delete:{operationId:'delete_dynamic'}},
  '/nested':{post:{operationId:'nested',requestBody:{content:{'application/json':{schema:{type:'object',properties:{nested:{type:'object'}}}}}}}}
 }});
 assert.deepEqual(openapiPreview(doc,'https://api.example.com').tools.map(x=>x.name),['get_record']);
 const writes=openapiWriteCandidates(doc,'https://api.example.com/v1');
 assert.deepEqual(writes.map(x=>x.method),['POST','PUT','PATCH','DELETE']);
 assert.equal(writes[0].url,'https://api.example.com/v1/record');
 assert.deepEqual(writes[0].params,[{name:'name',in:'body',type:'string',required:true},{name:'active',in:'body',type:'boolean',required:false}]);
 assert.deepEqual(writes[3].params,[]);
 assert.ok(writes.every(x=>!Object.hasOwn(x,'write_policy')));
});
test('write import skips ambiguous or unsupported upstream definitions',()=>{
 const schema={type:'object',properties:{state:{type:'string',enum:['active','paused']}}};
 const doc=parseOpenapi({openapi:'3.1.0',paths:{'/status':{post:{operationId:'update_status',requestBody:{content:{'application/json':{schema}}}}},'//other.example.com':{delete:{operationId:'cross_host'}},'/resource':{delete:{operationId:'delete_resource',parameters:[{name:'id',in:'query'}]}}}});
 assert.deepEqual(openapiWriteCandidates(doc,'https://api.example.com'),[]);
 assert.throws(()=>openapiWriteCandidates(doc,'http://localhost'));
});

test('local request-body and schema references import bounded nested objects and arrays',()=>{
 const doc=parseOpenapi({openapi:'3.1.0',components:{requestBodies:{Write:{content:{'application/json':{schema:{$ref:'#/components/schemas/Record'}}}}},schemas:{Record:{type:'object',required:['name','details'],properties:{name:{type:'string'},details:{$ref:'#/components/schemas/Details'}}},Details:{type:'object',required:['tags'],properties:{tags:{type:'array',maxItems:3,items:{type:'string',minLength:1,maxLength:20}},enabled:{type:'boolean'}}}}},paths:{'/records':{post:{operationId:'create_record',requestBody:{$ref:'#/components/requestBodies/Write'}}}}});
 const [candidate]=openapiWriteCandidates(doc,'https://api.example.com');
 assert.equal(candidate.name,'create_record');
 assert.deepEqual(candidate.params[0],{name:'name',in:'body',type:'string',required:true});
 assert.equal(candidate.params[1].schema.properties.tags.maxItems,3);
 assert.equal(candidate.params[1].schema.additionalProperties,false);
});
test('remote, recursive, ambiguous and over-broad schemas are not imported',()=>{
 const schemas=[{$ref:'https://api.example.com/schema.json'},{$ref:'#/components/schemas/Loop'},{type:'object',additionalProperties:true,properties:{}},{type:'object',properties:{items:{type:'array',items:{type:'string',pattern:'x'}}}}];
 for(const schema of schemas){
 const doc=parseOpenapi({openapi:'3.1.0',components:{schemas:{Loop:{type:'object',properties:{child:{$ref:'#/components/schemas/Loop'}}}}},paths:{'/records':{post:{operationId:'create_record',requestBody:{content:{'application/json':{schema}}}}}}});
 assert.deepEqual(openapiWriteCandidates(doc,'https://api.example.com'),[]);
 }
});

test('OpenAPI write candidates compile whole declared path parameters with local references',()=>{
 const doc=parseOpenapi({openapi:'3.1.0',components:{parameters:{Record:{name:'id',in:'path',required:true,schema:{type:'string',maxLength:50}}}},paths:{'/records/{id}':{patch:{operationId:'update_record',parameters:[{$ref:'#/components/parameters/Record'}],requestBody:{content:{'application/json':{schema:{type:'object',properties:{name:{type:'string'}},required:['name']}}}}}},'/unsafe/{id}':{delete:{operationId:'unsafe'}},'/partial/x{id}':{delete:{operationId:'partial',parameters:[{$ref:'#/components/parameters/Record'}]}}}});
 const tools=openapiWriteCandidates(doc,'https://api.example.com/v1');assert.equal(tools.length,1);assert.equal(tools[0].name,'update_record');assert.equal(tools[0].params[0].in,'path');assert.equal(tools[0].params[0].schema.maxLength,50);
});
