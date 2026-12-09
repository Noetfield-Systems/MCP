const $=id=>document.getElementById(id),state={signed:false,busy:false,workflows:[],receipt:null,source:null};
const appName='Country intelligence',sourceName='World Bank Country Facts';
const make=(tag,value)=>{const n=document.createElement(tag);n.textContent=String(value??'');return n};
async function api(path,method='GET',data,headers={}){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(25000)});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'HTTP_'+r.status);return j;
}
const status=s=>{$('apps-status').textContent=s};
const workflow=()=>state.workflows.find(w=>w.id===$('apps-workflow').value);
const compatible=w=>w.name===appName&&w.nodes?.length===3&&w.nodes[0].id==='input'&&w.nodes[0].type==='input'&&w.nodes[1].id==='read'&&w.nodes[1].type==='mcp_read'&&w.nodes[1].tool==='country_facts'&&/^owned:[a-f0-9-]{36}$/i.test(w.nodes[1].source)&&Object.keys(w.nodes[1].args||{}).length===1&&w.nodes[1].args?.country?.$ref==='input.trigger.country'&&!w.nodes[1].when&&w.nodes[2].id==='output'&&w.nodes[2].type==='output'&&w.nodes[2].value?.$ref==='read';
function controls(){
 const enabled=state.signed&&!state.busy;
 for(const id of ['apps-source','apps-workflow','apps-country','apps-history'])$(id).disabled=!enabled;
 $('apps-starter').disabled=!enabled;$('apps-compose').disabled=!enabled||!$('apps-source').value;
 $('apps-run').disabled=!enabled||!workflow();$('apps-refresh').disabled=!enabled||!workflow();$('apps-export').disabled=!enabled||!state.receipt;
}
async function task(work){if(state.busy)return;state.busy=true;controls();try{await work()}catch(e){status(e.message==='FREE_SERVER_LIMIT_REACHED'?'Existing server limit reached. Reuse a published country integration, or manage your servers in Studio.':e.message)}finally{state.busy=false;controls()}}
async function loadSources(){
 const d=await api('/api/servers/read-sources'),selected=$('apps-source').value;
 const rows=d.sources.filter(s=>s.source.startsWith('owned:')&&s.name===sourceName);
 $('apps-source').replaceChildren(new Option('Select an existing integration',''),...rows.map(s=>new Option(s.name+' · '+s.slug,s.source)));
 if(rows.some(s=>s.source===selected))$('apps-source').value=selected;
}
async function loadWorkflows(id){
 const d=await api('/api/workflows');state.workflows=d.workflows.filter(compatible);
 const selected=id||$('apps-workflow').value||new URLSearchParams(location.search).get('workflow')||'';
 $('apps-workflow').replaceChildren(new Option('Select a saved workflow',''),...state.workflows.map(w=>new Option(w.name+' · '+w.id.slice(0,8)+' · v'+w.version,w.id)));
 if(state.workflows.some(w=>w.id===selected))$('apps-workflow').value=selected;
}
function clearReceipt(){state.receipt=null;$('apps-country-result').replaceChildren();$('apps-receipt').textContent='';$('apps-result-status').textContent='No run selected.'}
function renderReceipt(run){
 clearReceipt();state.receipt=run;$('apps-receipt').textContent=JSON.stringify(run,null,2);
 $('apps-result-status').textContent=run.status+' · workflow v'+run.workflow_version+' · receipt '+run.id+(run.error?' · '+run.error:'');
 if(run.status!=='succeeded')return;
 const raw=run.output?.data?.content?.find(c=>c.type==='text')?.text;let data;
 try{data=JSON.parse(raw)}catch{}
 const country=Array.isArray(data)&&Array.isArray(data[1])?data[1][0]:null;
 if(!country||typeof country.name!=='string'){$('apps-result-status').textContent+=' · No country record returned by source.';return}
 const rows=[['Country',country.name],['ISO code',country.iso2Code],['Region',country.region?.value],['Income classification',country.incomeLevel?.value],['Capital city',country.capitalCity]];
 for(const [k,v] of rows)$('apps-country-result').append(make('dt',k),make('dd',v||'Not supplied'));
}
async function history(id){
 const w=workflow();if(!w){clearReceipt();$('apps-history').replaceChildren(new Option('Select a run',''));return}
 const d=await api('/api/workflows/'+w.id+'/runs');const selected=id||$('apps-history').value||d.runs[0]?.id||'';
 $('apps-history').replaceChildren(new Option('Select a run',''),...d.runs.map(r=>new Option(r.status+' · '+new Date(r.started_at).toLocaleString(),r.id)));
 if(d.runs.some(r=>r.id===selected)){$('apps-history').value=selected;await showRun(selected)}else clearReceipt();
}
async function showRun(id){if(!id){clearReceipt();return}const {run}=await api('/api/workflows/runs/'+encodeURIComponent(id));if(run.workflow_id!==workflow()?.id)throw Error('RUN_WORKFLOW_MISMATCH');renderReceipt(run)}
async function checkSource(source){
 const d=await api('/api/servers/'+source.slice(6));const tools=d.server?.published_snapshot?.tools||[];
 if(d.server.status!=='published'||!tools.some(t=>t.name==='country_facts'&&t.method==='GET'&&t.url==='https://api.worldbank.org/v2/country/{country}?format=json'&&t.params?.length===1&&t.params[0].name==='country'&&t.params[0].in==='path'&&t.params[0].type==='string'&&t.params[0].required===true))throw Error('SOURCE_CONTRACT_CHANGED_USE_STUDIO');
}
$('apps-starter').onclick=()=>task(async()=>{
 status('Creating the existing World Bank starter…');
 const created=await api('/api/servers/from-template','POST',{template_id:'world_bank_countries'});
 await api('/api/servers/'+created.server.id+'/publish','POST',{visibility:'private'});
 await loadSources();$('apps-source').value='owned:'+created.server.id;status('Private integration published. Compose a workflow to run actual reads.');
});
$('apps-compose').onclick=()=>task(async()=>{
 const source=$('apps-source').value;if(!source.startsWith('owned:'))throw Error('SELECT_INTEGRATION');
 await checkSource(source);
 const existing=state.workflows.find(w=>w.nodes[1].source===source);
 const w=existing||(await api('/api/workflows','POST',{name:appName,nodes:[{id:'input',type:'input',label:'Country request',value:{}},{id:'read',type:'mcp_read',label:'World Bank country facts',source,tool:'country_facts',args:{country:{$ref:'input.trigger.country'}}},{id:'output',type:'output',label:'Observed country record',value:{$ref:'read'}}]})).workflow;
 await loadWorkflows(w.id);historyReplace(w.id);await history();status('Saved native workflow. Ready to run a country lookup.');
});
function historyReplace(id){const url=new URL(location.href);if(id)url.searchParams.set('workflow',id);else url.searchParams.delete('workflow');window.history.replaceState(null,'',url)}
$('apps-workflow').onchange=()=>task(async()=>{historyReplace(workflow()?.id);$('apps-history').value='';await history()});
$('apps-history').onchange=()=>task(()=>showRun($('apps-history').value));
$('apps-refresh').onclick=()=>task(()=>history());
$('apps-run-form').onsubmit=e=>{e.preventDefault();void task(async()=>{
 const w=workflow(),country=$('apps-country').value.trim().toUpperCase();
 if(!w||!(/^[A-Z]{2}$/.test(country)))throw Error('SELECT_WORKFLOW_AND_VALID_COUNTRY');
 const {workflows}=await api('/api/workflows');const current=workflows.find(x=>x.id===w.id);if(!current||current.version!==w.version||!compatible(current))throw Error('WORKFLOW_CHANGED_RELOAD');await checkSource(w.nodes[1].source);
 clearReceipt();status('Executing the saved workflow with the supplied country code…');
 const triggers=(await api('/api/workflows/'+w.id+'/triggers')).triggers;
 const t=triggers.find(t=>t.enabled&&t.kind==='event')||(await api('/api/workflows/'+w.id+'/triggers','POST',{kind:'event'})).trigger;
 const out=await api('/api/workflows/'+w.id+'/triggers/'+t.id+'/events','POST',{country},{'Idempotency-Key':crypto.randomUUID()});
 for(let i=0;i<25;i++){
  const {run}=await api('/api/workflows/runs/'+out.id);
  if(run.status!=='running'){renderReceipt(run);await history(run.id);status('Workflow '+run.status+'. Actual receipt retained.');return}
  await new Promise(resolve=>setTimeout(resolve,1600));
 }
 await history(out.id);status('Run still active. Refresh persisted history; do not submit a duplicate.');
})};
$('apps-export').onclick=()=>{if(!state.receipt)return;const url=URL.createObjectURL(new Blob([JSON.stringify(state.receipt,null,2)+'\n'],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='foundry-workflow-receipt-'+state.receipt.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
void task(async()=>{try{await api('/api/me')}catch(e){$('apps-signin').hidden=false;status('Sign in to configure and run an application.');return}state.signed=true;await loadSources();await loadWorkflows();await history();status('Choose an existing integration or create a private starter.')});
