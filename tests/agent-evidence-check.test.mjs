import test from 'node:test';
import assert from 'node:assert/strict';
import {callEvidenceCheck} from '../src/agent-evidence-check.mjs';
const row={id:'happy_path',passed:true,evidence_ref:'test:1'};
const receipt={operation:'reference_feature_coverage',execution:'COMPLETED',independent_verification:false,input_sha256:'a'.repeat(64),result:{coverage:1/7,missing:['tool_schema_discovery']},offer_id:'agent-ready-api',offer_url:'https://www.noetfield.com/engineering/?practice=agent-enablement&offer=agent-ready-api#project-enquiry'};
test('forwards bounded inputs to fixed source endpoint and returns original receipt',async()=>{
 const result=await callEvidenceCheck({observed:[row]},async(url,opts)=>{
  assert.equal(url,'https://platform.noetfield.com/api/agent-integration-evidence-check');
  assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
  assert.deepEqual(JSON.parse(opts.body),{observed:[row]});
  return {ok:true,json:async()=>receipt};
 });
 assert.deepEqual(result.structuredContent,receipt);
});
test('rejects arbitrary tool, duplicated ids, URL references and malformed values before network',async()=>{
 for(const input of [{observed:[row,row]},{observed:[{...row,id:'unknown'}]},{observed:[{...row,evidence_ref:'https://private.example'}]},{observed:[{...row,passed:'true'}]},{observed:[row],operation:'arbitrary'}]){
  let called=false;const result=await callEvidenceCheck(input,async()=>{called=true;throw Error('unexpected')});
  assert.equal(called,false);assert.equal(result.isError,true);
 }
});
test('failed upstream and misleading claims cannot become completed results',async()=>{
 for(const response of [{ok:false},{ok:true,json:async()=>({...receipt,independent_verification:true})}]){
  const result=await callEvidenceCheck({observed:[row]},async()=>response);
  assert.equal(result.isError,true);assert.equal(result.structuredContent,undefined);
 }
});
