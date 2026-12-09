import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowInput,resolveValue,executeWorkflow,parseGeneratedWorkflow,triggerInput,triggerAuthorized,eventDefinition} from '../src/native-workflows.mjs';
import {workflowTemplate,workflowTemplates} from '../public/workflow-templates.mjs';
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

test('model-generated workflow cannot expand selected source or tool authorization',()=>{const tools=[{name:'search_servers'}];assert.equal(parseGeneratedWorkflow(JSON.stringify(example),'public',tools).nodes.length,3);assert.throws(()=>parseGeneratedWorkflow(JSON.stringify(example),'judgeme',tools),/GENERATED_TOOL_NOT_AUTHORIZED/);assert.throws(()=>parseGeneratedWorkflow(example,'public',[]),/GENERATED_TOOL_NOT_AUTHORIZED/);});

test('conditional value resolves only selected branch and requires a boolean',async()=>{
 const graph={name:'Conditional selection',nodes:[
 {id:'input',type:'input',label:'Input',value:{flag:true,available:'yes'}},
 {id:'choose',type:'condition',label:'Choose',value:{condition:{$ref:'input.flag'},whenTrue:{$ref:'input.available'},whenFalse:{$ref:'input.missing'}}},
 {id:'output',type:'output',label:'Output',value:{$ref:'choose'}}]};
 const run=()=>executeWorkflow({owner:'owner-a',workflow:graph,signal:new AbortController().signal});
 assert.equal(await run(),'yes');
 graph.nodes[0].value.flag='true';await assert.rejects(run,/CONDITION_MUST_BE_BOOLEAN/);
 graph.nodes[0].value.flag=false;await assert.rejects(run,/REFERENCE_NOT_FOUND/);
 graph.nodes[1].value.whenFalse='no';assert.equal(await run(),'no');
 graph.nodes[1].value.whenTrue={$ref:'output'};assert.throws(()=>workflowInput(graph),/INVALID_FORWARD_REFERENCE/);
 delete graph.nodes[1].value.whenFalse;assert.throws(()=>workflowInput(graph),/INVALID_CONDITION_NODE/);
});


test('explicit dependencies permit actual concurrent MCP reads and join',async()=>{
 const graph={name:'Parallel reads',nodes:[{id:'input',type:'input',label:'Input',value:{query:'x'}},...['left','right'].map(id=>({id,type:'mcp_read',label:id,source:'public',tool:'search_servers',dependsOn:['input'],args:{query:id}})),{id:'output',type:'output',label:'Join',value:{left:{$ref:'left.data'},right:{$ref:'right.data'}}}]};
 let active=0,peak=0,release;const both=new Promise(r=>{release=r});
 const result=await executeWorkflow({owner:'a',workflow:graph,signal:AbortSignal.timeout(2000),open:async()=>({tools:[{name:'search_servers'}],run:async(_,args)=>{peak=Math.max(peak,++active);if(active===2)release();await Promise.race([both,new Promise((_,reject)=>setTimeout(()=>reject(Error('NOT_PARALLEL')),300))]);active--;return {verified:true,source:'fixture',result:args.query}},close:async()=>{}})});
 assert.equal(peak,2);assert.deepEqual(result,{left:'left',right:'right'});
});
test('false guard skips external adapter entirely; lazy conditional selects successful branch',async()=>{
 const graph={name:'Guarded branch',nodes:[{id:'input',type:'input',label:'Input',value:{yes:true,no:false}},{id:'left',type:'mcp_read',label:'Left',source:'public',tool:'search_servers',args:{query:'yes'},when:{$ref:'input.yes'},dependsOn:[]},{id:'right',type:'mcp_read',label:'Right',source:'public',tool:'search_servers',args:{query:'no'},when:{$ref:'input.no'},dependsOn:[]},{id:'choice',type:'condition',label:'Select',value:{condition:{$ref:'input.yes'},whenTrue:{$ref:'left.data'},whenFalse:{$ref:'right.data'}}},{id:'output',type:'output',label:'Output',value:{$ref:'choice'}}]};
 const calls=[],states=[];const result=await executeWorkflow({owner:'a',workflow:graph,signal:new AbortController().signal,open:async()=>({tools:[{name:'search_servers'}],run:async(_,args)=>{calls.push(args.query);return {verified:true,source:'fixture',result:args.query}},close:async()=>{}}),onStep:async(n,s)=>states.push([n.id,s.status])});
 assert.equal(result,'yes');assert.deepEqual(calls,['yes']);assert.ok(states.some(([id,status])=>id==='right'&&status==='skipped'));
 graph.nodes[1].dependsOn=['right'];assert.throws(()=>workflowInput(graph),/INVALID_DEPENDENCY/);graph.nodes[1].dependsOn=[];graph.nodes[0].when={$ref:'input.yes'};assert.throws(()=>workflowInput(graph),/INVALID_GUARD/);
});

test('resume restores committed read without calling provider twice',async()=>{let calls=0;const result=await executeWorkflow({owner:'a',workflow:example,signal:AbortSignal.timeout(1000),checkpoints:{input:{status:'succeeded',output:{query:'weather'}},read:{status:'succeeded',output:{source:'fixture',verified:true,data:{saved:true}}}},open:async()=>{calls++;throw Error('DUPLICATE_READ')}});assert.deepEqual(result,{saved:true});assert.equal(calls,0)});
test('resume retries failed read and does not trust downstream checkpoint before dependency',async()=>{let calls=0;const result=await executeWorkflow({owner:'a',workflow:example,signal:AbortSignal.timeout(1000),checkpoints:{input:{status:'succeeded',output:{query:'weather'}},read:{status:'failed'},output:{status:'succeeded',output:'stale'}},open:async()=>({tools:[{name:'search_servers'}],run:async()=>{calls++;return {verified:true,source:'fixture',result:'fresh'}},close:async()=>{}})});assert.equal(result,'fresh');assert.equal(calls,1)});

test('automation triggers validate intervals and authenticate only exact webhook secret',()=>{assert.deepEqual(triggerInput({kind:'schedule',interval_minutes:5}),{kind:'schedule',interval:5});assert.throws(()=>triggerInput({kind:'schedule',interval_minutes:1}));assert.throws(()=>triggerInput({kind:'exec'}));const secret='a'.repeat(48),hash=createHash('sha256').update(secret).digest('hex');assert.equal(triggerAuthorized(secret,hash),true);assert.equal(triggerAuthorized('b'.repeat(48),hash),false);assert.equal(triggerAuthorized(secret,'invalid'),false)});
test('event payload is immutable input data, cannot smuggle graph references',()=>{const definition=eventDefinition(example,{event:'catalog.changed',id:'demo'});assert.equal(definition.nodes[0].value.trigger.event,'catalog.changed');assert.equal(example.nodes[0].value.trigger,undefined);assert.throws(()=>eventDefinition(example,{x:{$ref:'input.query'}}),/TRIGGER_REFERENCES_NOT_ALLOWED/);assert.throws(()=>eventDefinition(example,[]));});

test('generated JSON contract accepts a single complete fence and rejects malformed or ambiguous output',()=>{const tools=[{name:'search_servers'}],raw=JSON.stringify(example),fence='\x60\x60\x60json\n'+raw+'\n\x60\x60\x60';assert.equal(parseGeneratedWorkflow('Here is the workflow:\n'+fence,'public',tools).nodes.length,3);assert.throws(()=>parseGeneratedWorkflow(fence+'\n'+fence,'public',tools),/GENERATED_JSON_INVALID/);assert.throws(()=>parseGeneratedWorkflow('{"nodes":','public',tools),/GENERATED_JSON_INVALID/);assert.throws(()=>parseGeneratedWorkflow('{"error":"UNSUPPORTED_GOAL"}','public',tools),/UNSUPPORTED_GOAL/);assert.throws(()=>parseGeneratedWorkflow(fence,'judgeme',tools),/GENERATED_TOOL_NOT_AUTHORIZED/)});

test('authorized workflow write has stable run identity and resumes verified checkpoint without replay',async()=>{
 const run='a1234567-1234-1234-1234-123456789abc';
 const graph={name:'Write test',nodes:[{id:'input',type:'input',label:'Input',value:{name:'Updated'}},{id:'write',type:'mcp_write',label:'Write',server_id:run,grant_id:'b1234567-1234-1234-1234-123456789abc',tool:'rename_record',tool_fingerprint:'a'.repeat(64),args:{name:{$ref:'input.name'}}},{id:'output',type:'output',label:'Output',value:{$ref:'write.receipt'}}]};
 let calls=0;const checkpoints={};
 const options={owner:'owner',run,workflow:graph,signal:AbortSignal.timeout(2000),write:async x=>{calls++;assert.equal(x.run,run);assert.deepEqual(x.args,{name:'Updated'});return {verified:true,receipt:{verified:true,receipt_id:'receipt'}}},onStep:async(n,s)=>{checkpoints[n.id]=s}};
 assert.equal((await executeWorkflow(options)).receipt_id,'receipt');assert.equal(calls,1);
 assert.equal((await executeWorkflow({...options,checkpoints})).receipt_id,'receipt');assert.equal(calls,1);
 assert.throws(()=>parseGeneratedWorkflow(graph,'public',[]),/GENERATED_TOOL_NOT_AUTHORIZED/);
 const bad=structuredClone(graph);bad.nodes[1].args.request_id='override';assert.throws(()=>workflowInput(bad),/INVALID_WORKFLOW_WRITE_NODE/);
});

test('all workflow starters are valid independent editable read-only drafts and execute through the existing DAG',async()=>{for(const {id} of workflowTemplates()){const w=workflowTemplate(id),copy=workflowTemplate(id);assert.deepEqual(workflowInput(w),w);w.nodes[0].label='Changed';assert.notEqual(copy.nodes[0].label,w.nodes[0].label);assert.ok(w.nodes.every(n=>n.type!=='mcp_write'));const calls=[];const result=await executeWorkflow({owner:'fixture',run:'fixture',workflow:copy,signal:new AbortController().signal,open:async(owner,source)=>{assert.equal(source,'public');return {tools:[{name:'search_servers'}],run:async(tool,args)=>{calls.push(args.query);return {source:'public',verified:true,result:{query:args.query}}},close:async()=>{}}}});assert.ok(result);assert.equal(calls.length,id==='compare-integrations'?2:1);if(id==='conditional-search')assert.deepEqual(calls,['commerce']);}assert.equal(workflowTemplate('unknown'),null);});

test('webhook receipt access is opt-in, existing grants remain invocation-only',()=>{
 assert.deepEqual(triggerInput({kind:'webhook'}),{kind:'webhook',interval:null});
 assert.deepEqual(triggerInput({kind:'webhook',receipt_access:true}),{kind:'webhook',interval:null,receiptAccess:true});
 assert.throws(()=>triggerInput({kind:'event',receipt_access:true}),/INVALID_RECEIPT_ACCESS/);
 assert.throws(()=>triggerInput({kind:'webhook',receipt_access:'true'}),/INVALID_RECEIPT_ACCESS/);
});
