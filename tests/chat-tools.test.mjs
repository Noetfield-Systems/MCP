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

test('lazy schema discovery loads an omitted native tool on the next round and reuses exact reads',async()=>{
 const catalog=Array.from({length:9},(_,i)=>({name:'tool_'+i,description:'Generic '+i,inputSchema:{type:'object',properties:{secretSchemaMarker:{type:'string',description:'schema_'+i}}}}));
 let requests=0,reads=0;
 const tc=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
 const result=await augmentChat({owner:'a',source:'public',messages:[{role:'user',content:'Investigate missing dependency'}],endpoint:'https://fixture.test',model:'fixture',key:'fixture',signal:new AbortController().signal,maxRounds:4,
 open:async()=>({tools:catalog,run:async(name,args)=>{reads++;assert.equal(name,'tool_8');assert.deepEqual(args,{q:'dependency'});return {verified:true,source:'fixture',result:{dependency:'found'}}},close:async()=>{}}),
 request:async(_,options)=>{const b=JSON.parse(options.body);requests++;const names=b.tools.map(t=>t.function.name);let calls;
 if(requests===1){assert.ok(!names.includes('tool_8'));assert.ok(!JSON.stringify(b.tools).includes('schema_8'));calls=[tc('a','select_planning_tools',{names:['tool_8']})]}
 else if(requests===2){assert.ok(names.includes('tool_8'));calls=[tc('b','tool_8',{q:'dependency'})]}
 else if(requests===3){assert.match(b.messages.at(-1).content,/found/);calls=[tc('c','tool_8',{q:'dependency'})]}
 return new Response(JSON.stringify({choices:[{message:calls?{tool_calls:calls}:{content:'done'}}]}));}
 });
 assert.equal(reads,1);assert.equal(requests,4);assert.equal(result.receipts.length,3);assert.equal(result.receipts[0].kind,'catalog_selection');assert.equal(result.receipts[0].verified,false);assert.equal(result.receipts[2].kind,'cached_read');assert.equal(result.receipts[2].reused_from,'b');assert.match(result.messages.at(-1).content,/reused_tool_call_id/);assert.doesNotMatch(result.messages.at(-1).content,/dependency.*found/);
});

test('explicit multi-source discovery isolates identical native names and preserves partial availability',async()=>{
 const {openPlanningSources,validChatSource}=await import('../src/chat-tools.mjs');
 assert.ok(validChatSource(['public','google:calendar']));assert.equal(validChatSource(['public','public']),false);assert.equal(validChatSource(['public','none']),false);
 const invoked=[],closed=[];
 const connected=await openPlanningSources('owner',['public','google:calendar','judgeme'],new AbortController().signal,async(owner,source)=>{
  assert.equal(owner,'owner');if(source==='judgeme')throw Error('unavailable');
  return {tools:[{name:'lookup',inputSchema:{type:'object'}}],run:async(name,args)=>{invoked.push([source,name,args]);return {verified:true,source,result:{ok:true}}},close:async()=>{closed.push(source)}};
 });
 assert.deepEqual(connected.tools.map(t=>t.name),['s0_lookup','s1_lookup']);
 assert.deepEqual(connected.unavailable,['judgeme']);
 await connected.run('s1_lookup',{q:'calendar'});assert.deepEqual(invoked,[['google:calendar','lookup',{q:'calendar'}]]);
 await assert.rejects(connected.run('lookup',{}),/TOOL_NOT_ALLOWED/);await connected.close();assert.equal(closed.length,2);
});

test('all selected sources unavailable does not invent reads or prevent ordinary model reply',async()=>{
 const result=await augmentChat({owner:'a',source:['public','google:calendar'],messages:[{role:'user',content:'What can be answered without sources?'}],endpoint:'https://fixture.test',model:'fixture',key:'fixture',signal:new AbortController().signal,open:async()=>{throw Error('UNAVAILABLE')},request:async()=>{throw Error('must not call tool model without available tools')}});
 assert.equal(result.receipts.length,2);assert.ok(result.receipts.every(r=>r.verified===false&&r.kind==='source_unavailable'));
 assert.match(result.messages.at(-1).content,/No authorized read tools/);
});
test('canonical equivalent nested arguments reuse the original observed result without duplicate payload',async()=>{
 let reads=0,round=0;const invoke=(id,args)=>({id,type:'function',function:{name:'search_servers',arguments:JSON.stringify(args)}});
 const out=await augmentChat({owner:'a',source:'public',messages:[{role:'user',content:'Find evidence'}],endpoint:'https://fixture.test',model:'fixture',key:'fixture',signal:new AbortController().signal,maxRounds:3,open:async()=>({tools,run:async()=>{reads++;return {verified:true,source:'fixture',result:{marker:'ORIGINAL_OBSERVED_PAYLOAD'}}},close:async()=>{}}),request:async()=>new Response(JSON.stringify({choices:[{message:++round===1?{tool_calls:[invoke('first',{a:{x:1,y:2},b:[3,4]})]}:round===2?{tool_calls:[invoke('second',{b:[3,4],a:{y:2,x:1}})]}:{content:'done'}}]}))});
 assert.equal(reads,1);assert.equal(out.receipts[1].kind,'cached_read');assert.equal(out.receipts[1].reused_from,'first');assert.equal(out.messages.filter(m=>typeof m.content==='string'&&m.content.includes('ORIGINAL_OBSERVED_PAYLOAD')).length,1);
});

test('query discovery reaches tools outside initial compact catalog and pages actual result without another source call',async()=>{
 const catalog=Array.from({length:200},(_,i)=>({name:'tool_'+i,description:i===199?'rare invoice reconciliation dependency':'generic record '+i,inputSchema:{type:'object',properties:{q:{type:'string'}}}}));
 let rounds=0,reads=0;const tc=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
 const out=await augmentChat({owner:'a',source:'public',messages:[{role:'user',content:'Review project'}],endpoint:'https://fixture.test',key:'fixture',model:'fixture',signal:new AbortController().signal,maxRounds:4,
 open:async()=>({tools:catalog,run:async(name)=>{reads++;assert.equal(name,'tool_199');return {verified:true,source:'fixture',result:{large:'x'.repeat(6500)+'MISSING_DEPENDENCY_FOUND'+'y'.repeat(30000)}}},close:async()=>{}}),
 request:async(_,opt)=>{const body=JSON.parse(opt.body),names=body.tools.map(t=>t.function.name);rounds++;let calls;
 if(rounds===1){assert.ok(!names.includes('tool_199'));assert.ok(!JSON.stringify(body.messages).includes('tool_199'));calls=[tc('c1','select_planning_tools',{query:'invoice reconciliation dependency'})]}
 if(rounds===2){assert.ok(names.includes('tool_199'));calls=[tc('c2','tool_199',{})]}
 if(rounds===3){const result=JSON.parse(body.messages.at(-1).content);assert.equal(result.evidence_id,'E1');assert.equal(result.next_offset,6000);assert.ok(result.sha256.length===64);assert.ok(!result.excerpt.includes('MISSING_DEPENDENCY_FOUND'));assert.ok(names.includes('read_planning_evidence'));calls=[tc('c3','read_planning_evidence',{evidence_id:result.evidence_id,offset:result.next_offset})]}
 if(rounds===4)assert.match(body.messages.at(-1).content,/MISSING_DEPENDENCY_FOUND/);
 return new Response(JSON.stringify({choices:[{message:calls?{tool_calls:calls}:{content:'done'}}]}))}});
 assert.equal(reads,1);assert.equal(rounds,4);assert.equal(out.receipts[0].verified,false);assert.equal(out.receipts[1].verified,true);assert.equal(out.receipts[1].evidence_id,'E1');assert.equal(out.receipts[2].kind,'evidence_page');assert.equal(out.receipts[2].verified,false);
});

test('malformed provider call batch never executes and next existing round can recover',async()=>{
 let runs=0,round=0;
 const out=await augmentChat({owner:'a',source:'public',messages:[{role:'user',content:'Find weather'}],endpoint:'https://fixture.test',key:'fixture',model:'fixture',signal:new AbortController().signal,maxRounds:2,
 open:async()=>({tools,run:async(name,args)=>{runs++;assert.equal(name,'search_servers');assert.equal(args.query,'weather');return {verified:true,source:'fixture',result:{observed:'weather'}}},close:async()=>{}}),
 request:async(_,opt)=>{round++;const b=JSON.parse(opt.body);if(round===2){assert.match(b.messages.at(-1).content,/rejected without execution/);assert.ok(!b.messages.some(m=>m.tool_calls));}return new Response(JSON.stringify({choices:[{message:{tool_calls:round===1?[call,{...call,id:'bad',function:{name:'unauthorized_write',arguments:'{}'}}]:[call]}}]}))}});
 assert.equal(runs,1);assert.equal(round,2);assert.equal(out.receipts[0].kind,'tool_call_rejected');assert.equal(out.receipts[0].verified,false);assert.equal(out.receipts[1].verified,true);
});
test('exhausted invalid tool batch is disclosed without exceeding rounds or inventing reads',async()=>{
 let requests=0;const out=await augmentChat({owner:'a',source:'public',messages:[],endpoint:'https://fixture.test',model:'fixture',key:'fixture',signal:new AbortController().signal,maxRounds:2,
 open:async()=>({tools,run:async()=>{throw Error('must not execute')},close:async()=>{}}),
 request:async()=>{requests++;return new Response(JSON.stringify({choices:[{message:{tool_calls:[{...call,function:{...call.function,arguments:'[]'}}]}}]}))}});
 assert.equal(requests,2);assert.equal(out.receipts.length,2);assert.ok(out.receipts.every(r=>r.kind==='tool_call_rejected'&&!r.verified));assert.match(out.messages.at(-1).content,/disclose the missing source evidence/);
});
