import test from 'node:test';
import assert from 'node:assert/strict';
import {externalCatalog,endpointURL,openExternalSource} from '../src/external-mcp.mjs';
import {validSource} from '../src/chat-tools.mjs';
import {workflowInput,executeWorkflow} from '../src/native-workflows.mjs';
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',source='external:'+id,owner='alice';
const read={name:'get_record',description:'Read record',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}};
const catalog=externalCatalog([read,{...read,name:'delete_record',annotations:{readOnlyHint:false}},{...read,name:'contradictory',annotations:{readOnlyHint:true,destructiveHint:true}},{...read,name:'unsupported',inputSchema:{type:'object',properties:{x:{type:'string',pattern:'x'}}}}]);
test('external source catalog retains only compatible explicitly read-annotated tools',()=>{
 assert.equal(catalog.length,1);assert.equal(catalog[0].name,'get_record');assert.ok(validSource(source));assert.throws(()=>externalCatalog([read,read]));
 for(const url of ['http://example.com/mcp','https://localhost/mcp','https://127.0.0.1/mcp','https://example.com/mcp?token=secret','https://a:b@example.com/mcp','https://example.com/mcp#secret'])assert.throws(()=>endpointURL(url));
});
test('remote source enforces owner, selected schema, drift and revocation and is usable by existing workflow',async()=>{
 let row={id,owner_id:owner,endpoint:'https://api.example.com/mcp',revision:1,tools:catalog,auth_kind:'none'},calls=0,closed=0;
 const query=async(sql,args)=>({rows:row&&args[0]===id&&args[1]===owner?[row]:[]});
 const open=async()=>({tools:catalog,run:async(name,args)=>{calls++;assert.equal(name,'get_record');return {content:[{type:'text',text:args.id}]}},close:async()=>{closed++}});
 const connect=(o,s,signal)=>openExternalSource(o,s,signal,{query,open,readCredential:async()=>null});
 await assert.rejects(connect('other',source),/EXTERNAL_SOURCE_NOT_FOUND/);
 const adapter=await connect(owner,source);await assert.rejects(adapter.run('other',{}),/TOOL_NOT_ALLOWED/);await assert.rejects(adapter.run('get_record',{id:3}),/INVALID_TOOL_ARGUMENTS/);await assert.rejects(adapter.run('get_record',{id:'ok',extra:true}),/INVALID_TOOL_ARGUMENTS/);
 const graph={name:'External read',nodes:[{id:'input',type:'input',label:'Input',value:{id:'real'}},{id:'read',type:'mcp_read',label:'Read',source,tool:'get_record',args:{id:{$ref:'input.id'}}},{id:'output',type:'output',label:'Output',value:{$ref:'read'}}]};
 assert.equal(workflowInput(graph).nodes[1].source,source);
 const output=await executeWorkflow({owner,run:id,workflow:graph,signal:new AbortController().signal,open:connect});assert.equal(output.verified,true);assert.equal(calls,1);
 row={...row,revision:2};await assert.rejects(adapter.run('get_record',{id:'x'}),/EXTERNAL_CONTRACT_CHANGED/);
 row={...row,tools:[{...catalog[0],contract:'different'}]};await assert.rejects(connect(owner,source),/EXTERNAL_CONTRACT_CHANGED/);
 row=null;await assert.rejects(adapter.run('get_record',{id:'x'}),/EXTERNAL_SOURCE_NOT_FOUND/);await adapter.close();assert.equal(calls,1);assert.ok(closed>=3);
});

test('official SDK root dialect metadata and empty object schemas are accepted without discarding constraints',()=>{
 const [t]=externalCatalog([{...read,inputSchema:{$schema:'https://json-schema.org/draft/2020-12/schema',type:'object',additionalProperties:false}}]);
 assert.deepEqual(t.inputSchema.required,[]);assert.equal(t.inputSchema.type,'object');
 assert.equal(externalCatalog([{...read,inputSchema:{$schema:'https://example.com/untrusted',type:'object',properties:{}}}]).length,0);
 assert.equal(externalCatalog([{...read,inputSchema:{$schema:'https://json-schema.org/draft/2020-12/schema',type:'object',properties:{id:{type:'string',pattern:'must-not-drop'}}}}]).length,0);
});
