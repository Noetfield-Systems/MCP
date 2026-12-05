import test from 'node:test';
import assert from 'node:assert/strict';
import {gatewayExecute,gatewayProviders,registerProviderGateway} from '../src/provider-gateway.mjs';
const g={id:'tenant-a',scopes:['google-workspace:read']},j={id:'tenant-b',scopes:['judgeme:invoke']};
test('gateway never exposes tools to anonymous, legacy or unrelated scopes',()=>{
 for(const p of [null,{id:'legacy',scopes:null},{id:'x',scopes:['managed:invoke']}]){assert.deepEqual(gatewayProviders(p),[]);registerProviderGateway({registerTool(){assert.fail('unexpected tool')}},p)}
 assert.deepEqual(gatewayProviders(g),['google']);assert.deepEqual(gatewayProviders(j),['judgeme']);
});
test('cross provider, malformed arguments and writes never reach adapters',async()=>{
 const google=()=>assert.fail('unexpected google call'),judge=()=>assert.fail('unexpected judge call');
 for(const [p,a] of [[g,{provider:'judgeme',operation:'discover'}],[j,{provider:'google',service:'tasks',operation:'discover'}],[g,{provider:'google',service:'constructor',operation:'discover'}],[g,{provider:'google',service:'tasks',operation:'read',tool:'list_tasks',arguments_json:'[]'}],[j,{provider:'judgeme',operation:'read',tool:'delete_review'}],[g,{provider:'google',service:'tasks',operation:'discover',tool:'list_tasks'}]])await assert.rejects(gatewayExecute(p,a,{google,judge}));
});
test('google dispatch preserves tenant and separates discovery from actual provider read',async()=>{
 const calls=[],google=async(...args)=>{calls.push(args);return args[2]?{result:{content:[]}}:{tools:[]}};
 const d=await gatewayExecute(g,{provider:'google',service:'tasks',operation:'discover'},{google});assert.equal(d.provider_read_verified,false);
 const v=await gatewayExecute(g,{provider:'google',service:'tasks',operation:'read',tool:'list_task_lists'},{google});assert.equal(v.provider_read_verified,true);assert.deepEqual(calls[1],['tenant-a','tasks','list_task_lists',{}]);
 const e=await gatewayExecute(g,{provider:'google',service:'tasks',operation:'read',tool:'list_task_lists'},{google:async()=>({result:{isError:true}})});assert.equal(e.provider_read_verified,false);
});
test('judge discovery is local and read dispatch retains tenant',async()=>{
 const d=await gatewayExecute(j,{provider:'judgeme',operation:'discover'},{judge:()=>assert.fail('discovery must not call provider')});assert.equal(d.provider_read_verified,false);assert.equal(d.tools.length,2);
 const v=await gatewayExecute(j,{provider:'judgeme',operation:'read',tool:'judgeme_get_product_rating_summary',arguments_json:'{"product_handle":"example"}'},{judge:async(...a)=>{assert.deepEqual(a,['tenant-b','judgeme_get_product_rating_summary',{product_handle:'example'}]);return {complete:true}}});assert.equal(v.provider_read_verified,true);
});
