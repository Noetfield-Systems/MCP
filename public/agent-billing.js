import {operationForms,buildOperationArguments} from "./agent-operation-forms.mjs";
const $=id=>document.getElementById(id);
const request=async(path,body)=>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d};
const message=s=>$('status').textContent=s;
const append=(parent,tag,value)=>{const e=document.createElement(tag);e.textContent=String(value??'');parent.append(e);return e};
function render(parent,v,depth=0){if(depth>5)return;if(v===null||v===undefined)return;if(typeof v!=='object'){append(parent,'p',v);return}if(Array.isArray(v)){for(const item of v.slice(0,30)){const card=document.createElement('article');parent.append(card);render(card,item,depth+1)}return}for(const [k,x] of Object.entries(v)){if(x===null||x===undefined)continue;append(parent,'h3',k.replaceAll('_',' '));if(typeof x==='string'&&/^https:\/\//.test(x)){try{const url=new URL(x);if(url.protocol==='https:'){const a=append(parent,'a',url.href);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';continue}}catch{}}render(parent,x,depth+1)}}
function showOperation(){
 const operation=$('operation').value,form=operationForms[operation],box=$('operation-fields');box.replaceChildren();
 for(const f of form?.fields||[]){
  const label=append(box,'label',f.label),id='arg-'+f.key;label.htmlFor=id;
  const input=document.createElement(f.type==='select'?'select':['textarea','json'].includes(f.type)?'textarea':'input');
  input.id=id;
  if(f.type==='select'){if(!f.required)append(input,'option','Default').value='';for(const v of f.options)append(input,'option',v).value=v;}
  else if(f.type==='boolean'){input.type='checkbox';input.checked=true;}
  else if(input.tagName==='TEXTAREA'){input.rows=f.type==='json'?5:3;input.placeholder=f.type==='json'?'Paste structured data from previous results':''}
  else input.type=f.type==='number'?'number':'text';
  input.required=f.required;label.append(input);
 }
 $('run').textContent=form?.label||'Run action';$('run').disabled=!form;
}
async function loadWorkspace({preserve=false}={}){
 const p=$('product').value;if(!p)return;const w=await request('/api/billing/agents/workspace/'+p);
 $('usage').textContent=w.successful_calls_this_month+' / '+w.monthly_limit+' completed operations this month · '+w.remaining_calls+' remaining';
 const menu=$('operation'),previous=menu.value,available=w.operations.filter(x=>Object.hasOwn(operationForms,x));
 if(!preserve||!available.includes(previous)){menu.replaceChildren();for(const op of available)append(menu,'option',operationForms[op].label).value=op;menu.value=available.includes(previous)?previous:available.includes('research_company')?'research_company':available.includes('classify_reply')?'classify_reply':available[0]||'';showOperation()}
 $('history').replaceChildren();for(const x of w.runs){const a=document.createElement('article');$('history').append(a);append(a,'h3',x.operation.replaceAll('_',' ')+' · '+x.status);if(x.result)render(a,x.result)}
}
async function start(){try{await request('/api/me')}catch{$('sign').hidden=false;message('Sign in to continue.');return}try{const d=await request('/api/billing/agents');message('Choose a subscription or manage existing access.');for(const b of document.querySelectorAll('[data-plan]'))b.disabled=!d.available_plans.includes(b.dataset.plan);$('portal').hidden=false;$('access').textContent='Lead: '+(d.entitlements.lead||'Not subscribed')+' · Sales: '+(d.entitlements.sales||'Not subscribed');for(const p of ['lead','sales'])if(d.entitlements[p]){const o=append($('product'),'option',p==='lead'?'Lead Agent':'Sales Agent');o.value=p}if($('product').options.length){$('workspace').hidden=false;await loadWorkspace()}}catch(e){message('Subscriptions are currently unavailable: '+e.message)}}
for(const b of document.querySelectorAll('[data-plan]'))b.onclick=async()=>{b.disabled=true;try{const d=await request('/api/billing/agents/checkout',{plan:b.dataset.plan});location.assign(d.url)}catch(e){message(e.message==='MANAGE_EXISTING_SUBSCRIPTION'?'Manage your existing subscription in the billing portal.':e.message);b.disabled=false}};
$('portal').onclick=async()=>{try{location.assign((await request('/api/billing/agents/portal',{})).url)}catch(e){message(e.message)}};
$('product').onchange=()=>{$('results').replaceChildren();$('workspace-status').textContent='';loadWorkspace().catch(e=>$('workspace-status').textContent=e.message)};
$('operation').onchange=showOperation;
$('run').onclick=async()=>{
 const p=$('product').value,operation=$('operation').value,form=operationForms[operation],status=$('workspace-status');if(!form)return;
 const values={};for(const f of form.fields){const input=$('arg-'+f.key);values[f.key]=f.type==='boolean'?input.checked:input.value;}
 let args;try{args=buildOperationArguments(operation,values)}catch(e){status.textContent=e.message;return}
 $('run').disabled=true;$('product').disabled=true;$('operation').disabled=true;status.textContent='Running '+form.label.toLowerCase()+'…';
 try{const d=await request('/api/billing/agents/workspace/'+p+'/run',{operation,arguments:args});$('results').replaceChildren();render($('results'),d.result);status.textContent='Operation completed.';await loadWorkspace({preserve:true})}
 catch(e){status.textContent=e.message==='AGENT_MONTHLY_LIMIT'?'Your monthly operation allowance is used. Manage your subscription or wait for the next UTC month.':e.message}
 finally{$('run').disabled=false;$('product').disabled=false;$('operation').disabled=false}
};start();