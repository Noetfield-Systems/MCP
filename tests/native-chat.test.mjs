import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTurn,planningMessages,providerEvents,PROVIDERS,sealProviderKey,openProviderKey,modelCatalog,NATIVE_CHAT_SCHEMA_SQL} from '../src/native-chat.mjs';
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
test('persistent provider key is bound to account and provider using existing encryption',()=>{const old=process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY;process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY='a'.repeat(64);try{const key='sk-example-1234',cipher=sealProviderKey(key,'owner-a','openai');assert.ok(!cipher.includes(key));assert.equal(openProviderKey(cipher,'owner-a','openai'),key);assert.throws(()=>openProviderKey(cipher,'owner-b','openai'));assert.throws(()=>openProviderKey(cipher,'owner-a','deepseek'));assert.equal(validateTurn({provider:'openai',model:'test',prompt:'test'}).key,undefined)}finally{if(old===undefined)delete process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY;else process.env.FOUNDRY_UPSTREAM_ENCRYPTION_KEY=old}});
test('model catalog only exposes observed capability metadata',()=>{const rows=modelCatalog({data:[{id:'vendor/model',context_length:8000,supported_parameters:['tools'],architecture:{input_modalities:['text']},secret:'ignore'},{id:'bad model'}]});assert.equal(rows.length,1);assert.equal(rows[0].tool_calling,true);assert.equal(rows[0].context_length,8000);assert.equal(rows[0].secret,undefined);assert.equal(modelCatalog({data:[{id:'unknown'}]})[0].tool_calling,null)});

test('managed turn pins free router and rejects supplied key and paid model',()=>{assert.equal(validateTurn({provider:'managed',model:'openrouter/free',prompt:'test',source:'none'}).provider,'managed');assert.throws(()=>validateTurn({provider:'managed',model:'paid-model',prompt:'test'}));assert.throws(()=>validateTurn({provider:'managed',model:'openrouter/free',key:'user-key-123',prompt:'test'}));});

test('explicit plan mode preserves evidence context without granting execution authority',()=>{
 const input={provider:'deepseek',model:'test',prompt:'Review the project'};
 assert.equal(validateTurn({...input,mode:'plan'}).mode,'plan');assert.throws(()=>validateTurn({...input,mode:'execute'}),/INVALID_CHAT_MODE/);
 const messages=[{role:'system',content:'Project context'},{role:'user',content:'Review project'}];
 assert.equal(planningMessages(messages,'chat'),messages);
 const plan=planningMessages(messages,'plan');assert.deepEqual(plan.slice(1),messages);assert.match(plan[0].content,/planning candidate, not an executed workflow/);assert.match(plan[0].content,/verification criteria/);
});

test('Hugging Face customer-funded chat input supports the existing inference path',()=>{const x=validateTurn({provider:'huggingface',model:'Qwen/Qwen3.5-9B',prompt:'test',source:'none'});assert.equal(x.provider,'huggingface');assert.equal(x.model,'Qwen/Qwen3.5-9B');});

test('native chat migration has paired PostgreSQL dollar quoting and valid block terminator',()=>{const tags=NATIVE_CHAT_SCHEMA_SQL.match(/\$native_chat_migration\$/g);assert.equal(tags.length,2);assert.match(NATIVE_CHAT_SCHEMA_SQL,/DO \$native_chat_migration\$ BEGIN/);assert.match(NATIVE_CHAT_SCHEMA_SQL,/END IF; END; \$native_chat_migration\$;/);assert.doesNotMatch(NATIVE_CHAT_SCHEMA_SQL,/DO \$\s+BEGIN/)});
