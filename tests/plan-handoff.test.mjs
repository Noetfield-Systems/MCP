import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePlanHandoff} from '../public/plan-handoff.mjs';
const allowed=['public','google:calendar'];
const plan={role:'assistant',mode:'plan',content:'Inspect source and verify outcome.',provider:'deepseek',model:'deepseek-chat',planning_sources:'public'};
test('saved plan handoff preserves exactly one supported source and original model',()=>{assert.deepEqual(preparePlanHandoff({messages:[plan]},0,allowed),{goal:plan.content,source:'public',truncated:false,provider:'deepseek',model:'deepseek-chat',requiresSourceSelection:false})});
test('multi source or unavailable source does not silently expand authority',()=>{for(const planning_sources of [['public','google:calendar'],'none','google:docs',undefined]){const h=preparePlanHandoff({messages:[{...plan,planning_sources}]},0,allowed);assert.equal(h.source,'');assert.equal(h.requiresSourceSelection,true)}});
test('non-plan messages and invalid indexes are rejected; oversized plan is explicitly truncated',()=>{assert.throws(()=>preparePlanHandoff({messages:[{...plan,mode:'chat'}]},0,allowed),/PLAN_NOT_FOUND/);assert.throws(()=>preparePlanHandoff({messages:[plan]},1,allowed),/PLAN_NOT_FOUND/);const h=preparePlanHandoff({messages:[{...plan,content:'x'.repeat(6001)}]},0,allowed);assert.equal(h.goal.length,6000);assert.equal(h.truncated,true)});
