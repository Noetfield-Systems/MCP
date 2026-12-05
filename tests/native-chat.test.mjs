import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTurn,providerEvents,PROVIDERS} from '../src/native-chat.mjs';
test('fixed provider URLs and input validation',()=>{
 const valid={provider:'deepseek',model:'test-model',key:'example-key',prompt:' Hello '};
 assert.equal(validateTurn(valid).prompt,'Hello');
 for(const changes of [{provider:'https://evil.example'},{provider:'__proto__'},{key:'bad\nkeyxxx'},{prompt:' '},{model:'bad model'}])assert.throws(()=>validateTurn({...valid,...changes}));
 assert.equal(new URL(PROVIDERS.deepseek).hostname,'api.deepseek.com');
});
const stream=(...chunks)=>new ReadableStream({start(c){for(const s of chunks)c.enqueue(new TextEncoder().encode(s));c.close()}});
test('provider SSE handles split frames and done marker',async()=>{
 const events=[];for await(const v of providerEvents(stream('data: {"choices":[{"delta":{"content":"hel','lo"}}]}\n\ndata: [DONE]\n\n')))events.push(v);
 assert.equal(events[0].choices[0].delta.content,'hello');
});
test('provider SSE rejects incomplete and error streams',async()=>{
 await assert.rejects(async()=>{for await(const _ of providerEvents(stream('data: {"choices":[]}\n\n'))){}},/INTERRUPTED/);
 await assert.rejects(async()=>{for await(const _ of providerEvents(stream('data: {"error":{"message":"provider failure"}}\n\n'))){}},/PROVIDER_STREAM_ERROR/);
});