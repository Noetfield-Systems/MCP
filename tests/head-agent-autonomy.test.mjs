import test from 'node:test';
import assert from 'node:assert/strict';
import {decision,observed} from '../src/head-agent-autonomy.mjs';
import {createHash} from 'node:crypto';
test('only fixed model decisions allowed',()=>{
 assert.deepEqual(decision('{"worker":"worker-a","action":"correct"}'),{worker:'worker-a',action:'correct'});
 for(const bad of ['{}','{"worker":"head","action":"correct"}','{"worker":"worker-a","action":"delete"}'])assert.throws(()=>decision(bad));
});
test('explanatory fields are discarded, never dispatched',()=>assert.deepEqual(decision('{"worker":"worker-a","action":"correct","target":"ignored"}'),{worker:'worker-a',action:'correct'}));
test('model observation must match native output hash and agent',()=>{
 const s={id:'s',agent_id:'a',turns:[{revision:0,job_id:'j',task:{status:'NEEDS_REVIEW',agent_id:'a',output:'result'},attempts:[{id:'r',status:'OUTPUT_GENERATED',provider:'fixture',model:'fixture',output_hash:createHash('sha256').update('result').digest('hex'),started_at:'2026-12-05T00:00:00Z',finished_at:'2026-12-05T00:00:01Z'}]}]};
 assert.equal(observed(s,0).evidence.run_id,'r');s.turns[0].attempts[0].output_hash='bad';assert.throws(()=>observed(s,0));
});

test('one explicit choice in prose or fenced JSON is accepted',()=>{
 assert.deepEqual(decision('I recommend checking the result. DECISION: B_CORRECT'),{worker:'worker-b',action:'correct'});
 assert.deepEqual(decision('Here is the decision:\n```json\n{"worker":"worker-a","action":"explain"}\n```'),{worker:'worker-a',action:'explain'});
 assert.deepEqual(decision('A_RECHECK'),{worker:'worker-a',action:'recheck'});
 for(const bad of ['DECISION: A_RECHECK\nDECISION: B_EXPLAIN','A_RECHECK or B_CORRECT','No decision','DECISION: A_DELETE'])assert.throws(()=>decision(bad));
});
