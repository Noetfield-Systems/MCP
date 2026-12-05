import test from 'node:test';
import assert from 'node:assert/strict';
import {augmentChat,parseToolCall,toolDefinitions,validSource} from '../src/chat-tools.mjs';
const call={id:'call_1',type:'function',function:{name:'search_servers',arguments:'{"query":"weather"}'}};
const tools=[{name:'search_servers',description:'Search',inputSchema:{type:'object',properties:{query:{type:'string'}}}}];
test('only selected discovered read tool can be called',()=>{assert.ok(validSource('public'));assert.ok(validSource('google:calendar'));assert.equal(validSource('https://evil.example'),false);assert.equal(toolDefinitions(tools).length,1);assert.deepEqual(parseToolCall(call,new Set(['search_servers'])),{name:'search_servers',args:{query:'weather'}});assert.throws(()=>parseToolCall(call,new Set(['different'])));assert.throws(()=>parseToolCall({...call,function:{...call.function,arguments:'[]'}},new Set(['search_servers'])))});
test('model-driven read passes real adapter result to subsequent model context and records outcome',async()=>{
 let requests=0,runs=0,closed=false;
 const out=await augmentChat({owner:'owner-a',source:'public',messages:[{role:'user',content:'Find a weather server'}],endpoint:'https://api.example.test',model:'fixture',key:'fixture',signal:new AbortController().signal,
 open:async(owner,source)=>{assert.equal(owner,'owner-a');assert.equal(source,'public');return {tools,run:async(name,args)=>{runs++;assert.equal(name,'search_servers');assert.equal(args.query,'weather');return {verified:true,source:'fixture-source',result:{rows:['observed fixture result']}}},close:async()=>{closed=true}}},
 request:async(_url,options)=>{const body=JSON.parse(options.body);requests++;assert.equal(body.tools[0].function.name,'search_servers');if(requests===2)assert.match(body.messages.at(-1).content,/observed fixture result/);return new Response(JSON.stringify({choices:[{message:requests===1?{tool_calls:[call]}:{content:'done'}}]}))}});
 assert.equal(runs,1);assert.equal(requests,2);assert.equal(closed,true);assert.deepEqual(out.receipts,[{tool:'search_servers',source:'fixture-source',verified:true}]);assert.equal(out.messages.at(-1).role,'tool');
});
test('no source means no tool requests',async()=>{const messages=[{role:'user',content:'Hello'}];assert.deepEqual(await augmentChat({source:'none',messages}),{messages,receipts:[]})});
