import test from 'node:test';import assert from 'node:assert/strict';import {writeDefinition,writeInput,writeAllowed,executeManagedWrite} from '../src/managed-write.mjs';import {keyGrant,writeScope} from '../src/agent-access.mjs';
const server={id:'2a38eeff-8548-4786-a68b-285017e216d3',owner_id:'owner',visibility:'private'};
const tool={name:'rename_record',method:'PATCH',url:'https://api.example.com/record/1',params:[{name:'name',in:'body',type:'string',required:true}],write_policy:{side_effect:'internal_write',idempotency:'required',readback_url:'https://api.example.com/record/1',readback_pointer:'/name',expected_arg:'name'}};
test('schema-bound writes, fixed upstream and independent readback',()=>{assert.equal(writeDefinition(tool).target,tool.url);assert.deepEqual(writeInput(tool,{name:'new',request_id:'unique-test-123'}).body,{name:'new'});for(const args of [{name:'new'},{name:1,request_id:'unique-test-123'},{name:'new',admin:true,request_id:'unique-test-123'}])assert.throws(()=>writeInput(tool,args));assert.throws(()=>writeDefinition({...tool,write_policy:{...tool.write_policy,readback_url:'https://other.example.com/record/1'}}));assert.throws(()=>writeDefinition({...tool,method:'DELETE'}));});
test('no anonymous, legacy, wrong owner, or general managed grant may write',()=>{const scope=writeScope(server.id,tool.name);for(const p of [null,{id:'owner',scopes:null},{id:'owner',scopes:['managed:invoke']},{id:'other',scopes:[scope]}])assert.equal(writeAllowed(server,tool,p),false);assert.equal(writeAllowed(server,tool,{id:'owner',scopes:[scope]}),true);assert.equal(writeAllowed({...server,visibility:'public'},tool,{id:'owner',scopes:[scope]}),false);assert.deepEqual(keyGrant({scopes:[scope]}).scopes,[scope]);});

test('PUT and DELETE retain schema, scope and readback requirements',()=>{const put={...tool,method:'PUT'};assert.equal(writeDefinition(put).target,tool.url);assert.deepEqual(writeInput(put,{name:'new',request_id:'unique-put-123'}).body,{name:'new'});const del={...tool,method:'DELETE',params:[],write_policy:{side_effect:'internal_write',idempotency:'required',readback_url:'https://api.example.com/record/1/status',readback_pointer:'/deleted',expected_value:true}};assert.deepEqual(writeInput(del,{request_id:'unique-delete-123'}).body,{});assert.throws(()=>writeDefinition({...del,write_policy:{...del.write_policy,readback_url:del.url}}),/DELETE_REQUIRES_DISTINCT_READBACK/);assert.throws(()=>writeInput(del,{request_id:'unique-delete-123',unexpected:true}));assert.equal(writeAllowed(server,del,{id:'owner',scopes:['managed:invoke']}),false);});

test('OAuth managed write reuses durable receipt, exact scope, and independent readback',async()=>{
 const names=['PUBLIC_URL','FOUNDRY_OAUTH_ENCRYPTION_KEY','FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON'],prior=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 try{
  process.env.PUBLIC_URL='https://mcp.noetfield.com';process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY='1'.repeat(64);process.env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON=JSON.stringify({fixture:{authorization_url:'https://auth.example.com/authorize',token_url:'https://auth.example.com/token',api_origin:'https://api.example.com/',client_id:'fixture-client',client_secret:'fixture-secret',scope:'read write',write_scopes:['write']}});
  const principal={id:'owner',scopes:[writeScope(server.id,tool.name)]};const calls=[];let saved,hash,claims=0;
  const query=async(sql,values)=>{
   if(sql.includes('FROM server_upstream_keys'))return {rows:[]};
   if(sql.includes('FROM server_oauth_bindings'))return {rows:[{provider:'fixture'}]};
   if(sql.startsWith('INSERT INTO managed_write_receipts')){claims++;if(saved)return {rowCount:0};hash=values[3];return {rowCount:1,rows:[{receipt_id:values[4]}]}}
   if(sql.startsWith('SELECT request_hash'))return {rows:[{request_hash:hash,state:'verified',receipt:saved,receipt_id:saved.receipt_id}]};
   if(sql.includes("SET state='verified'")){saved=JSON.parse(values[1]);return {rowCount:1}}
   throw Error('UNEXPECTED_QUERY');
  };
  const accessToken=async(owner,provider,scopes)=>{assert.equal(owner,'owner');assert.equal(provider,'fixture');assert.deepEqual(scopes,['write']);return 'fixture_access_token'};
  const request=async(url,options)=>{calls.push({url,method:options.method});assert.equal(options.authorization,'Bearer fixture_access_token');assert.equal(options.authorizedHost,'api.example.com');if(options.method==='PATCH'){assert.deepEqual(options.body,{name:'new'});assert.match(options.idempotencyKey,/^[0-9a-f]{64}$/);return {status:200,body:'{}'}}return {status:200,body:JSON.stringify({name:'new'})}};
  const args={name:'new',request_id:'unique-oauth-123'};
  const result=await executeManagedWrite(server,tool,args,principal,{query,request,accessToken});
  assert.equal(result.verified,true);assert.equal(calls.length,2);assert.deepEqual(calls.map(c=>c.method),['PATCH','GET']);
  const replay=await executeManagedWrite(server,tool,args,principal,{query,request,accessToken});assert.equal(replay.replayed,true);assert.equal(calls.length,2);
  await assert.rejects(executeManagedWrite(server,tool,{...args,request_id:'denied-oauth-123'},principal,{query,request,accessToken:async()=>{throw Error('OAUTH_UPSTREAM_WRITE_SCOPE_REQUIRED')}}),/OAUTH_UPSTREAM_WRITE_SCOPE_REQUIRED/);assert.equal(claims,2);assert.equal(calls.length,2);
  await assert.rejects(executeManagedWrite(server,tool,args,{id:'owner',scopes:['managed:invoke']},{query,request,accessToken}),/MCP_WRITE_SCOPE_REQUIRED/);assert.equal(calls.length,2);
 }finally{for(const n of names)if(prior[n]===undefined)delete process.env[n];else process.env[n]=prior[n]}
});

test('nested write contract agrees with MCP schema and execution input validation',async()=>{
 const {schemaFor}=await import('../src/managed-execution.mjs');
 const structured={...tool,params:[...tool.params,{name:'details',in:'body',type:'object',required:true,schema:{type:'object',required:['tags'],additionalProperties:false,properties:{tags:{type:'array',maxItems:2,items:{type:'string',maxLength:10}},enabled:{type:'boolean'}}}}]};
 const valid={name:'new',details:{tags:['one','two'],enabled:true},request_id:'structured-1234'};
 assert.equal(schemaFor(structured.params,true).safeParse(valid).success,true);
 assert.deepEqual(writeInput(structured,valid).body,{name:'new',details:{tags:['one','two'],enabled:true}});
 for(const details of [{tags:['one','two','three']},{tags:[4]},{tags:['one'],admin:true},{enabled:true},{tags:['x'.repeat(11)]}]){
  const bad={...valid,details};assert.equal(schemaFor(structured.params,true).safeParse(bad).success,false);assert.throws(()=>writeInput(structured,bad));
 }
 assert.throws(()=>writeDefinition({...structured,write_policy:{...structured.write_policy,expected_arg:'details'}}));
});

test('dynamic write targets and readback bind the same safe resource identifier',()=>{
 const dynamic={...tool,url:'https://api.example.com/records/{id}',params:[{name:'id',in:'path',type:'string',required:true},...tool.params],write_policy:{...tool.write_policy,readback_url:'https://api.example.com/records/{id}/status'}};
 const args={id:'record-123',name:'new',request_id:'dynamic-12345'};
 const data=writeInput(dynamic,args);
 assert.equal(data.target,'https://api.example.com/records/record-123');
 assert.equal(data.readback,'https://api.example.com/records/record-123/status');
 assert.deepEqual(data.body,{name:'new'});
 for(const id of ['..','.','a/b','a%2fb','a?x=1','a#fragment','https://other.example.com','a\\b',''])assert.throws(()=>writeInput(dynamic,{...args,id}));
 assert.throws(()=>writeDefinition({...dynamic,write_policy:{...dynamic.write_policy,readback_url:'https://api.example.com/records/another/status'}}));
 assert.throws(()=>writeDefinition({...dynamic,params:dynamic.params.slice(1)}));
 assert.throws(()=>writeDefinition({...dynamic,method:'DELETE',write_policy:{...dynamic.write_policy,readback_url:dynamic.url}}));
});
