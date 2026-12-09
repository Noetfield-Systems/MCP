import test from 'node:test';import assert from 'node:assert/strict';import {workflowClient} from '../public/examples/foundry-workflow-client.mjs';
test('server-side client invokes exact trigger with event ID and reads returned run only',async()=>{
 const id='11111111-1111-4111-8111-111111111111',runId='22222222-2222-4222-8222-222222222222',secret='a'.repeat(48);let calls=0;
 const c=workflowClient({triggerId:id,secret,request:async(url,init)=>{calls++;assert.equal(init.headers.Authorization,'Bearer '+secret);assert.equal(init.redirect,'error');
 if(calls===1){assert.equal(url,'https://mcp.noetfield.com/api/workflows/hooks/'+id);assert.equal(init.method,'POST');assert.equal(init.headers['Idempotency-Key'],'fixture-event-123');assert.deepEqual(JSON.parse(init.body),{country:'CA'});return Response.json({id:runId,status:'running'},{status:202})}
 assert.equal(url,'https://mcp.noetfield.com/api/workflows/hooks/'+id+'/runs/'+runId);assert.equal(init.method,'GET');return Response.json({run:{id:runId,status:'succeeded',output:{verified:true}}})}});
 const admitted=await c.invoke({country:'CA'},'fixture-event-123');assert.equal(admitted.status,'running');assert.equal((await c.receipt(admitted.id)).status,'succeeded');await assert.rejects(c.receipt('../other'));await assert.rejects(c.invoke({},'short'));assert.equal(calls,2);
});
