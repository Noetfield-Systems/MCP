import {operationForms,buildOperationArguments} from './agent-operation-forms.mjs';
const operationDefinition=(p,n)=>Object.hasOwn(operationForms,n)?[n,operationForms[n].label,operationForms[n].description,operationForms[n].fields]:undefined;
const parseOperationFields=(p,n,values)=>buildOperationArguments(n,values);
const $=id=>document.getElementById(id);
const request=async(path,body)=>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});let d;try{d=await r.json()}catch{throw Error('Service response unavailable')}if(!r.ok)throw Error(d.error||'Request failed');return d};
const message=s=>$('status').textContent=s,runMessage=s=>$('run-status').textContent=s;
const append=(parent,tag,v)=>{const e=document.createElement(tag);if(v!==undefined)e.textContent=String(v);parent.append(e);return e};
const human=s=>String(s).replaceAll('_',' ');
let w=null,revision=0,running=false,result=null;
function render(parent,v,depth=0){
 if(v===null||v===undefined){append(parent,'span','Unknown');return}
 if(typeof v!=='object'){if(typeof v==='string'){try{const u=new URL(v);if(u.protocol==='https:'&&!u.username&&!u.password){const a=append(parent,'a',v);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return}}catch{}}append(parent,'span',v);return}
 if(depth>7){append(parent,'p','More detail is available in the JSON export.');return}
 if(Array.isArray(v)){if(!v.length){append(parent,'p','No records returned.');return}const list=append(parent,'ol');for(const x of v.slice(0,30))render(append(list,'li'),x,depth+1);if(v.length>30)append(parent,'p','Showing 30 of '+v.length+' records. Export for all records.');return}
 const dl=append(parent,'dl');for(const [k,x] of Object.entries(v))if(x===null||typeof x!=='object'){append(dl,'dt',human(k));render(append(dl,'dd'),x,depth+1)}if(!dl.childElementCount)dl.remove();
 for(const [k,x] of Object.entries(v))if(x!==null&&typeof x==='object'){const d=append(parent,'details');append(d,'summary',human(k)+(Array.isArray(x)?' ('+x.length+')':''));const box=append(d,'div');let built=false;d.addEventListener('toggle',()=>{if(d.open&&!built){built=true;render(box,x,depth+1)}});if(depth===0&&['sources','evidence','opportunities','draft'].includes(k))d.open=true}
}
function show(v){result=v;$('results').replaceChildren();render($('results'),v);$('export').hidden=false}
function clear(){result=null;$('results').replaceChildren();append($('results'),'p','Results will appear here after execution.');$('export').hidden=true}
function fields(){
 const def=operationDefinition($('product').value,$('operation').value);$('fields').replaceChildren();$('reuse').hidden=true;if(!def){$('run').disabled=true;return}
 $('operation-description').textContent=def[2];
 for(const f of def[3]){
  const label=append($('fields'),'label',f.label+(f.required?'':' (optional)'));label.htmlFor='field-'+f.key;let el;
  if(f.type==='choice'){el=append($('fields'),'select');if(!f.required)append(el,'option','Default').value='';for(const v of f.options)append(el,'option',human(v)).value=v}
  else if(['textarea','object','array'].includes(f.type)){el=append($('fields'),'textarea');el.rows=4;if(f.type!=='textarea')el.dataset.json='true'}
  else{el=append($('fields'),'input');el.type=f.type==='boolean'?'checkbox':f.type==='number'?'number':'text';if(f.type==='number'){el.min=f.min;el.max=f.max;el.step=['impact','fit','urgency'].includes(f.key)?'any':'1'}}
  el.id='field-'+f.key;el.required=f.required;if(f.default!==undefined)el.value=f.default;if(f.placeholder)el.placeholder=f.placeholder;
 }
 $('reuse').hidden=!(def[0]==='prepare_proposal'&&w?.runs.some(x=>x.status==='completed'&&x.result?.schema==='sales.recommendation.v1'&&x.result.offer));
 $('run').disabled=running||!w?.remaining_calls;
}
async function loadWorkspace(preserve=false){const p=$('product').value;if(!p)return;const rev=++revision,chosen=$('operation').value;
 if(!preserve){w=null;$('operation').replaceChildren();$('fields').replaceChildren();$('history').replaceChildren();$('run').disabled=true;clear();runMessage('Loading workspace…')}
 try{const next=await request('/api/billing/agents/workspace/'+p);if(rev!==revision)return;w=next;$('usage').textContent=w.successful_calls_this_month+' / '+w.monthly_limit+' completed · '+w.remaining_calls+' remaining';
 const names=w.operations.filter(n=>operationDefinition(p,n));if(!preserve||!names.includes(chosen)){$('operation').replaceChildren();for(const n of names)append($('operation'),'option',operationDefinition(p,n)[1]).value=n;fields()}
 $('history').replaceChildren();if(!w.runs.length)append($('history'),'p','No operation history yet.');for(const x of w.runs){const row=append($('history'),'div');row.className='ag-history';append(row,'span',(operationDefinition(p,x.operation)?.[1]||human(x.operation))+' · '+human(x.status));if(x.result&&x.status==='completed'){const b=append(row,'button','Inspect');b.onclick=()=>show(x.result)}}
 if(!preserve)runMessage('Choose an operation to begin.');
 }catch(e){if(rev!==revision)return;w=null;$('run').disabled=true;runMessage('Workspace unavailable: '+e.message)}
}
async function start(){message('Checking account and availability…');$('retry').hidden=true;$('sign').hidden=true;try{await request('/api/me')}catch{$('sign').hidden=false;message('Sign in to continue.');return}try{const d=await request('/api/billing/agents');message('Choose a subscription or manage existing access.');for(const b of document.querySelectorAll('[data-plan]'))b.disabled=!d.available_plans.includes(b.dataset.plan);$('portal').hidden=false;$('access').textContent='Lead: '+(d.entitlements.lead||'Not subscribed')+' · Sales: '+(d.entitlements.sales||'Not subscribed');$('product').replaceChildren();for(const p of ['lead','sales'])if(d.entitlements[p])append($('product'),'option',p==='lead'?'Lead Agent':'Sales Agent').value=p;if($('product').options.length){$('workspace').hidden=false;await loadWorkspace()}}catch(e){message('Subscriptions are currently unavailable: '+e.message);$('retry').hidden=false}}
$('retry').onclick=start;
for(const b of document.querySelectorAll('[data-plan]'))b.onclick=async()=>{b.disabled=true;try{const d=await request('/api/billing/agents/checkout',{plan:b.dataset.plan});location.assign(d.url)}catch(e){message(e.message==='MANAGE_EXISTING_SUBSCRIPTION'?'Manage your existing subscription in the billing portal.':e.message);b.disabled=false}};
$('portal').onclick=async()=>{try{location.assign((await request('/api/billing/agents/portal',{})).url)}catch(e){message(e.message)}};
$('product').onchange=()=>loadWorkspace();$('operation').onchange=fields;
$('reuse').onclick=()=>{const x=w?.runs.find(x=>x.status==='completed'&&x.result?.schema==='sales.recommendation.v1'&&x.result.offer);if(x&&$('field-recommendation'))$('field-recommendation').value=JSON.stringify(x.result,null,2)};
$('export').onclick=()=>{if(!result)return;const u=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='agent-result.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
$('operation-form').onsubmit=async e=>{e.preventDefault();if(running||!w?.remaining_calls)return;const p=$('product').value,op=$('operation').value,def=operationDefinition(p,op);if(!def)return;let args;try{args=parseOperationFields(p,op,Object.fromEntries(def[3].map(f=>{const el=$('field-'+f.key);return [f.key,f.type==='boolean'?el.checked:el.value]})))}catch(e){runMessage(e.message);return}
 running=true;$('run').disabled=true;$('product').disabled=true;$('operation').disabled=true;runMessage('Running '+def[1]+'…');try{const d=await request('/api/billing/agents/workspace/'+p+'/run',{operation:op,arguments:args});show(d.result);runMessage('Completed and saved to this workspace.');await loadWorkspace(true)}catch(e){runMessage(e.message==='AGENT_MONTHLY_LIMIT'?'Monthly allowance reached. Manage your subscription or wait for the next UTC month.':'Operation unavailable: '+e.message);await loadWorkspace(true)}finally{running=false;$('product').disabled=false;$('operation').disabled=false;$('run').disabled=!w?.remaining_calls}};
start();
