import test from 'node:test';
import assert from 'node:assert/strict';
import {listOwnedSources,openOwnedSource,isOwnedSource} from '../src/owned-read-source.mjs';
import {validSource} from '../src/chat-tools.mjs';
const id='00000000-0000-4000-8000-000000000001',owner='owner-a',source='owned:'+id;
const read={name:'list_domains',description:'Read domains',method:'GET',params:[{name:'limit',type:'integer',required:true}]};
const write={name:'send_email',method:'POST',params:[]};
const row={id,owner_id:owner,name:'Resend',slug:'resend-private',status:'published',published_revision:1,published_snapshot:{tools:[read,write]}};
test('owned sources are explicit UUID references and only list published read capabilities',async()=>{
 assert.equal(isOwnedSource(source),true);assert.equal(validSource(source),true);assert.equal(validSource('owned:https://example.com'),false);
 const rows=await listOwnedSources(owner,async(sql,args)=>{assert.match(sql,/owner_id=\$1/);assert.deepEqual(args,[owner]);return {rows:[row,{...row,published_snapshot:{tools:[write]}}]}});
 assert.deepEqual(rows,[{source,name:'Resend',slug:'resend-private',tool_count:1}]);
});
test('same shared execution, strict arguments, no writes, tenant pinned, revision rechecked',async()=>{
 let current=row,calls=0;
 const query=async(sql,args)=>{assert.match(sql,/s.owner_id=\$2/);assert.deepEqual(args,[id,owner]);return {rows:current?[current]:[]}};
 const execute=async(s,t,args,p)=>{calls++;assert.equal(s.owner_id,owner);assert.equal(t.name,read.name);assert.deepEqual(args,{limit:2});assert.equal(p.id,owner);return {content:[{type:'text',text:'[]'}]}};
 const adapter=await openOwnedSource(owner,source,new AbortController().signal,{query,execute});
 assert.equal(adapter.tools.length,1);
 await assert.rejects(adapter.run('send_email',{}),/TOOL_NOT_ALLOWED/);
 await assert.rejects(adapter.run(read.name,{limit:2,extra:'x'}),/INVALID_TOOL_ARGUMENTS/);
 await assert.rejects(adapter.run(read.name,{limit:'2'}),/INVALID_TOOL_ARGUMENTS/);
 const receipt=await adapter.run(read.name,{limit:2});assert.equal(receipt.verified,true);assert.equal(calls,1);
 current={...row,published_revision:2};await assert.rejects(adapter.run(read.name,{limit:2}),/SOURCE_REVISION_CHANGED/);
 current={...row,owner_id:'owner-b'};await assert.rejects(adapter.run(read.name,{limit:2}),/OWNED_SOURCE_NOT_AVAILABLE/);
 current=null;await assert.rejects(adapter.run(read.name,{limit:2}),/OWNED_SOURCE_NOT_AVAILABLE/);assert.equal(calls,1);
});
test('cancelled and foreign sources cannot execute',async()=>{
 const signal=AbortSignal.abort();
 await assert.rejects(openOwnedSource(owner,source,signal,{query:async()=>{assert.fail('query')}}),/CANCELLED/);
 await assert.rejects(openOwnedSource(owner,source,new AbortController().signal,{query:async()=>({rows:[{...row,owner_id:'owner-b'}]})}),/OWNED_SOURCE_NOT_AVAILABLE/);
});
