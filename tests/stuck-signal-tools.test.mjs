import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invokeStuckSignal,registerStuckSignalTools} from '../src/stuck-signal-tools.mjs';
test('native tool registration is read-only and routes only curated source IDs',async()=>{
 const registered=[];registerStuckSignalTools({registerTool(name,config){registered.push([name,config]);}});
 assert.equal(registered.length,3);assert.ok(registered.every(([n,c])=>c.annotations.readOnlyHint));
 const getter=async url=>{const u=new URL(url);assert.equal(u.hostname,'noetfield-commercial-discovery.sina-kazemnezhad-ca.workers.dev');assert.equal(u.searchParams.get('id'),'stillswitch');return {body:JSON.stringify({schema:'noetfield.stuck-signal-public.v1',operation:'verify_residual_pain',signals:[{id:'stillswitch',verified_residual_pain:false,buyer_intent:'UNCONFIRMED'}]})}};
 assert.equal((await invokeStuckSignal('verify_residual_pain',{id:'stillswitch'},getter)).signals.length,1);
 await assert.rejects(invokeStuckSignal('verify_residual_pain',{id:'https://evil.invalid'},getter),/UNKNOWN_SIGNAL/);
 await assert.rejects(invokeStuckSignal('verify_residual_pain',{id:'stillswitch'},async()=>({body:'{}'})),/UPSTREAM_CONTRACT_MISMATCH/);
});
