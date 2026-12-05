import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
const base='https://mcp.noetfield.com',wait=ms=>new Promise(r=>setTimeout(r,ms));
const password='Conformance!'+randomUUID(),email='customer-journey-'+randomUUID()+'@foundry.invalid';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
let created=false;
async function api(path,method='GET',data,timeout=15000){const response=await context.request.fetch(base+path,{method,...(data===undefined?{}:{data}),timeout});const body=await response.json();assert.ok(response.ok(),path+' '+response.status()+' '+(body.error||''));return body}
try{
 let deployment;
 for(let i=0;i<24;i++){try{deployment=(await api('/api/status')).deployment.git_sha;if(!process.env.GITHUB_SHA||deployment===process.env.GITHUB_SHA)break}catch{}await wait(5000)}
 assert.equal(deployment,process.env.GITHUB_SHA||deployment);
 await api('/api/auth/register','POST',{email,password});created=true;
 await page.goto(base+'/workflows');await page.waitForFunction(()=>!document.querySelector('#generate').disabled);page.on('dialog',d=>d.accept());
 await page.getByText('Generate a workflow with AI',{exact:true}).click();
 await page.locator('#ai-goal').fill('Create a three-node read-only workflow. Input value is {"query":"commerce"}. Next node uses discovered search_servers from source public with args {"query":{"$ref":"input.query"}}. Last output returns the entire read result. Use node IDs input, read, output. Return only valid JSON, no prose.');
 const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/workflows/generate')&&r.request().method()==='POST',{timeout:85000});await page.locator('#generate').click();const response=await responsePromise;const draft=await response.json();assert.ok(response.ok(),'GENERATION_'+response.status()+'_'+(draft.error||'UNKNOWN'));
 assert.equal(draft.generated,true);assert.equal(draft.executed,false);assert.equal(draft.generation.structured_output,true);assert.ok(draft.generation.receipt_id);assert.ok(draft.workflow.nodes.some(n=>n.type==='mcp_read'&&n.tool==='search_servers'));
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Generated and validated'));
 await page.locator('[data-node-id="input"]').click();await page.locator('#node-label').fill('Buyer search input');await page.locator('#apply').click();await page.locator('#workflow-name').fill('Reusable generated buyer discovery');await page.locator('#save').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Saved version 1.');await page.locator('#run').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Run succeeded',null,{timeout:115000}).catch(async e=>{throw Error('RUN_NOT_CONFIRMED: '+await page.locator('#status').innerText())});
 await page.waitForFunction(()=>{try{return JSON.parse(document.querySelector('#receipt').textContent).status==='succeeded'}catch{return false}});
 const receipt=JSON.parse(await page.locator('#receipt').innerText());assert.equal(receipt.status,'succeeded');assert.ok(Object.values(receipt.steps).some(s=>s.output?.verified===true&&s.output.source==='https://mcp.noetfield.com/mcp/foundry'));
 const list=(await api('/api/workflows')).workflows;const saved=list.find(w=>w.name==='Reusable generated buyer discovery');assert.ok(saved);assert.equal(saved.nodes[0].label,'Buyer search input');assert.equal(saved.id,receipt.workflow_id);
 await page.reload();await page.getByRole('button',{name:'Reusable generated buyer discovery · v1',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#runs').textContent.includes('succeeded'));assert.equal(await page.locator('[data-node-id="input"] strong').innerText(),'Buyer search input');
 console.log(JSON.stringify({classification:'REAL_NATURAL_LANGUAGE_WORKFLOW_CUSTOMER_LANE_FIXTURE',commit:deployment,workflow_id:saved.id,run_id:receipt.id,generated_by_managed_model:true,structured_output:true,visual_edit:true,save:true,persisted:true,real_mcp_read:true,reopened:true,provider:draft.generation.provider,model:draft.generation.model,inference_receipt:draft.generation.receipt_id,estimated_usd:draft.generation.estimated_usd,provider_latency_ms:draft.generation.provider_latency_ms,external_customer:false}));
}finally{if(created){const deleted=await api('/api/account','DELETE',{password});assert.equal(deleted.deleted,true);console.log('CUSTOMER_FIXTURE_DELETED')}await browser.close()}
