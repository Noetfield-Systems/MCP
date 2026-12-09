import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {modelApiRouter,parseModelRef,validateChatCompletion,extractSseUsage} from '../src/model-api.mjs';
import {PROVIDERS} from '../src/native-chat.mjs';

test('model references are provider-bound and cannot select arbitrary URLs',()=>{
 assert.deepEqual(parseModelRef('openai:gpt-4.1'),{provider:'openai',model:'gpt-4.1'});
 assert.deepEqual(parseModelRef('openrouter:anthropic/claude-3.7-sonnet'),{provider:'openrouter',model:'anthropic/claude-3.7-sonnet'});
 for(const value of ['https://evil.invalid','constructor:prototype','openai:','openai:../secret','openai:'+('x'.repeat(210))])assert.equal(parseModelRef(value),null);
});

test('chat completion validation accepts tool-calling messages and rejects oversized or malformed requests',()=>{
 const body={model:'openai:gpt-4.1',messages:[{role:'user',content:'Inspect this code.'},{role:'assistant',content:null,tool_calls:[{id:'call_1',type:'function',function:{name:'read_file',arguments:'{"path":"README.md"}'}}]}],tools:[{type:'function',function:{name:'read_file',description:'Read a file',parameters:{type:'object',properties:{path:{type:'string'}}}}}],stream:true,max_tokens:2048};
 assert.deepEqual(validateChatCompletion(body),{provider:'openai',model:'gpt-4.1',stream:true});
 assert.throws(()=>validateChatCompletion({model:'openai:gpt-4.1',messages:[]}),/INVALID_MESSAGES/);
 assert.throws(()=>validateChatCompletion({model:'openai:gpt-4.1',messages:[{role:'user',content:'x'}],max_tokens:9000}),/INVALID_MAX_TOKENS/);
 assert.throws(()=>validateChatCompletion({model:'openai:gpt-4.1',messages:[{role:'user',content:'x'}],tools:[{type:'function',function:{name:'bad name',parameters:{}}}]}),/INVALID_TOOL_SCHEMA/);
});

test('stream usage is parsed only from valid provider SSE data frames',()=>{
 const usage=extractSseUsage('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":4,"completion_tokens":6,"total_tokens":10}}\n\ndata: [DONE]\n','openai');
 assert.deepEqual(usage,{prompt_tokens:4,completion_tokens:6,total_tokens:10,reported_cost_usd:null});
 const priced=extractSseUsage('data: {"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3,"cost":0.004}}\n','openrouter');
 assert.equal(priced.reported_cost_usd,0.004);
});

test('scoped OpenAI-compatible endpoint lists only connected provider models and records BYOK usage',async()=>{
 const account='00000000-0000-4000-8000-000000000001',keyId='00000000-0000-4000-8000-000000000002';
 const sql=[];
 const query=async(statement,params=[])=>{
  sql.push({statement,params});
  if(statement.includes('SELECT provider FROM chat_provider_connections'))return {rows:[{provider:'openai'}]};
  if(statement.includes('INSERT INTO model_api_usage'))return {rows:[]};
  if(statement.includes('UPDATE model_api_usage'))return {rows:[]};
  return {rows:[]};
 };
 let upstreamBody;
 const app=express();
 app.use('/v1',express.json({limit:'2mb'}));
 app.use('/v1',modelApiRouter({
  readKey:async header=>header==='Bearer fdy_valid'?{id:account,key_id:keyId,scopes:['model:invoke']}:header==='Bearer fdy_wrong_scope'?{id:account,key_id:keyId,scopes:['builder:read']}:null,
  query,
  resolveKey:async(owner,provider)=>{assert.equal(owner,account);assert.equal(provider,'openai');return 'provider-secret';},
  catalog:async(provider,key)=>{assert.equal(provider,'openai');assert.equal(key,'provider-secret');return [{id:'gpt-4.1',name:'GPT 4.1',context_length:100000,tool_calling:true}];},
  fetcher:async(url,init)=>{
   assert.equal(url,PROVIDERS.openai);
   assert.equal(init.headers.Authorization,'Bearer provider-secret');
   upstreamBody=JSON.parse(init.body);
   return new Response(JSON.stringify({id:'chatcmpl_test',object:'chat.completion',choices:[{index:0,message:{role:'assistant',content:'ok'},finish_reason:'stop'}],usage:{prompt_tokens:5,completion_tokens:7,total_tokens:12}}),{status:200,headers:{'content-type':'application/json'}});
  }
 }));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const models=await fetch(base+'/v1/models',{headers:{Authorization:'Bearer fdy_valid'}});
  assert.equal(models.status,200);
  assert.equal((await models.json()).data[0].id,'openai:gpt-4.1');
  const denied=await fetch(base+'/v1/models',{headers:{Authorization:'Bearer fdy_wrong_scope'}});
  assert.equal(denied.status,403);
  const completion=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer fdy_valid','content-type':'application/json'},body:JSON.stringify({model:'openai:gpt-4.1',messages:[{role:'user',content:'hello'}],stream:false})});
  assert.equal(completion.status,200);
  assert.equal((await completion.json()).choices[0].message.content,'ok');
  assert.equal(upstreamBody.model,'gpt-4.1','provider prefix must not be forwarded upstream');
  assert.ok(sql.some(x=>x.statement.includes('INSERT INTO model_api_usage')));
  assert.ok(sql.some(x=>x.statement.includes('UPDATE model_api_usage')));
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
