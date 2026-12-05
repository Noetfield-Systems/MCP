import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowInput,resolveValue,executeWorkflow} from '../src/native-workflows.mjs';
const example={name:'Read public MCP directory',nodes:[
 {id:'input',type:'input',label:'Input',value:{query:'weather'}},
 {id:'read',type:'mcp_read',label:'Read',source:'public',tool:'search_servers',args:{query:{$ref:'input.query'}}},
 {id:'output',type:'output',label:'Output',value:{$ref:'read.data'}}
]};
test('validates portable workflow and rejects future or dangerous references',()=>{
 assert.equal(workflowInput(example).nodes.length,3);
 const bad=structuredClone(example);bad.nodes[1].args.query={$ref:'output.x'};assert.throws(()=>workflowInput(bad),/FORWARD_REFERENCE/);
 assert.throws(()=>resolveValue({$ref:'__proto__.x'},{}),/REFERENCE_NOT_FOUND/);
 const arbitrary=structuredClone(example);arbitrary.nodes[1].source='https://example.org';assert.throws(()=>workflowInput(arbitrary),/INVALID_MCP_NODE/);
});
test('execute uses discovered existing adapter and persists actual node outputs via callback',async()=>{
 let calls=0,closed=false;const steps=[];
 const result=await executeWorkflow({owner:'owner-a',workflow:example,signal:new AbortController().signal,open:async(owner,source)=>{assert.equal(owner,'owner-a');assert.equal(source,'public');return {tools:[{name:'search_servers'}],run:async(name,args)=>{calls++;assert.equal(name,'search_servers');assert.deepEqual(args,{query:'weather'});return {verified:true,source:'fixture',result:{observed:'fixture data'}}},close:async()=>{closed=true}}},onStep:async(n,r)=>steps.push([n.id,r.status])});
 assert.deepEqual(result,{observed:'fixture data'});assert.equal(calls,1);assert.ok(closed);assert.deepEqual(steps,[['input','running'],['input','succeeded'],['read','running'],['read','succeeded'],['output','running'],['output','succeeded']]);
});
test('no next node starts after cancellation',async()=>{let called=false;await assert.rejects(()=>executeWorkflow({owner:'owner-a',workflow:example,signal:new AbortController().signal,open:async()=>{called=true},shouldStop:async()=>true}),/WORKFLOW_CANCELLED/);assert.equal(called,false)});
test('unverified source result fails instead of completing',async()=>{await assert.rejects(()=>executeWorkflow({owner:'owner-a',workflow:example,signal:new AbortController().signal,open:async()=>({tools:[{name:'search_servers'}],run:async()=>({verified:false}),close:async()=>{}})}),/SOURCE_READ_FAILED/)});
