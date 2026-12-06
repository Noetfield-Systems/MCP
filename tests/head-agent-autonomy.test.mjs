import test from 'node:test';
import assert from 'node:assert/strict';
import {decision,verifyValue,jsonAnswer} from '../src/head-agent-autonomy.mjs';
test('head decision must choose pending check and eligible worker only',()=>{
 assert.deepEqual(decision('{"check":"C01","worker":"A"}',['C01'],{A:0,B:4,C:1}),{check:'C01',worker:'A'});
 assert.throws(()=>decision('{"check":"C01","worker":"B"}',['C01'],{A:0,B:4,C:1}));
 assert.throws(()=>decision('{"check":"C99","worker":"A"}',['C01'],{A:0,B:0,C:0}));
 assert.throws(()=>decision('{"check":"C01","worker":"A","url":"bad"}',['C01'],{A:0,B:0,C:0}));
});
test('source and worker values must match separate readback and expected criterion',()=>{
 assert.equal(verifyValue('{"value":true}',true,true,true),true);
 assert.equal(verifyValue('{"value":true}',true,false,true),false);
 assert.equal(verifyValue('{"value":"true"}',true,true,true),false);
 assert.equal(verifyValue('{"value":"'+ 'a'.repeat(40)+'"}','a'.repeat(40),'a'.repeat(40),null),true);
 assert.throws(()=>jsonAnswer('not JSON'));
});
