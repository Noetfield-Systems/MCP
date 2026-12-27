import test from 'node:test';
import assert from 'node:assert/strict';
import {STARTUP_PHASES,startupFailureEvent,reportStartupFailure,startupStep,startupStepSync,FoundryBootFailure} from '../src/startup-diagnostics.mjs';
test('every boot phase logs only bounded safe fields and fail-closes with same phase',async()=>{
 for(const phase of STARTUP_PHASES){
  const events=[];const e=new Error('postgres://user:password@private.example/customer?token=SECRET');e.code='28P01';e.stack='PRIVATE_STACK';e.cause={secret:'PII'};
  await assert.rejects(()=>startupStep(phase,async()=>{throw e},x=>events.push(x)),err=>err instanceof FoundryBootFailure&&err.phase===phase&&err.message==='FOUNDRY_BOOT_STAGE_FAILED');
  assert.deepEqual(events,[{event:'FOUNDRY_BOOT_STAGE_FAILED',phase,error_type:'Error',error_code:'28P01'}]);
  assert.doesNotMatch(JSON.stringify(events),/postgres|password|private.example|SECRET|PRIVATE_STACK|PII/);
 }
});
test('unknown error strings and arbitrary object getters never leak or prevent fail-closed projection',async()=>{
 const evil={get name(){throw Error('secret');},get code(){return 'PASSWORD123';},get message(){throw Error('private data');},get stack(){throw Error('raw stack');}};
 assert.deepEqual(startupFailureEvent('ORIGINAL_PRIVATE_PHASE',evil),{event:'FOUNDRY_BOOT_STAGE_FAILED',phase:'server_init',error_type:'UNKNOWN',error_code:'UNCLASSIFIED'});
 await assert.rejects(()=>startupStep('database_init',()=>{throw evil},()=>{throw Error('logger unavailable')}),FoundryBootFailure);
});
test('known Node errors preserved safely, success return unchanged, no retry and no extra diagnostic',async()=>{
 const events=[];let count=0;assert.equal(await startupStep('database_init',async()=>{count++;return 42},x=>events.push(x)),42);
 assert.equal(startupStepSync('workflow_recovery_start',()=>{count++;return 'native'},x=>events.push(x)),'native');
 const error=Object.assign(new Error('private host'),{code:'ECONNREFUSED'});
 assert.throws(()=>startupStepSync('workflow_recovery_start',()=>{count++;throw error},x=>events.push(x)),FoundryBootFailure);
 assert.equal(count,3);assert.deepEqual(events,[{event:'FOUNDRY_BOOT_STAGE_FAILED',phase:'workflow_recovery_start',error_type:'Error',error_code:'ECONNREFUSED'}]);
});
test('outer import wrapper does not duplicate inner stage failure or emit raw error',async()=>{
 const events=[];const emit=x=>events.push(x);
 await assert.rejects(()=>startupStep('server_import',()=>startupStep('database_init',()=>{throw new Error('raw')},emit),emit),e=>e.phase==='database_init');
 assert.equal(events.length,1);assert.equal(events[0].phase,'database_init');
 const e=reportStartupFailure('server_import',Object.assign(new SyntaxError('raw source line'),{code:'ERR_MODULE_NOT_FOUND'}),emit);
 assert.equal(e.phase,'server_import');assert.equal(events[1].error_type,'SyntaxError');assert.equal(events[1].error_code,'ERR_MODULE_NOT_FOUND');
});
