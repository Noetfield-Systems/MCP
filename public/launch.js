const $=id=>document.getElementById(id);
const feedback=$('launch-feedback'),create=$('launch-create'),test=$('launch-test'),publish=$('launch-publish');
let templates=[],draft=null,tested=false,account=false,busy=false;
const say=t=>{feedback.textContent=t;};
async function api(path,options={}){
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||('HTTP '+response.status));
 return data;
}
const jsonBody=obj=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});
function enable(){
 create.disabled=busy||!account||!$('launch-template').value||!!draft;
 test.disabled=busy||!draft||tested;
 publish.disabled=busy||!draft||!tested;
}
function anchor(label,href){
 const a=document.createElement('a');a.textContent=label+' ↗';a.href=href;a.rel='noopener';return a;
}
async function bootstrap(){
 try{
  const [data]=await Promise.all([api('/api/templates')]);
  templates=data.templates||[];
  const select=$('launch-template');select.replaceChildren();
  for(const t of templates){const o=document.createElement('option');o.value=t.id;o.textContent=t.name+' · '+t.tool_count+' tool(s)';select.append(o);}
  select.addEventListener('change',()=>{const t=templates.find(x=>x.id===select.value);$('launch-description').textContent=t?(t.description+' · Source: '+t.source):'';enable();});
  select.dispatchEvent(new Event('change'));
  try{await api('/api/me');account=true;say('Signed in. Choose a source, then create an isolated draft.');}
  catch{say('Sign in from the existing Studio first. Nothing will be created without your account.');$('launch-description').append(' · Sign in at /#studio.');}
 }catch(e){say('Could not load live templates: '+e.message);}
 enable();
}
create.addEventListener('click',async()=>{
 if(busy||!account||draft)return;busy=true;enable();say('Creating a real draft…');
 try{
  const t=templates.find(x=>x.id===$('launch-template').value);
  if(!t)throw Error('SELECT_A_TEMPLATE');
  const result=await api('/api/servers/from-template',jsonBody({template_id:t.id}));
  draft={server:result.server,sampleArgs:result.sample_args||{},template:t};
  say('Draft created: '+draft.server.slug+'. No tool was tested or published yet. Click Test.');
 }catch(e){say('Draft not created: '+e.message);}
 finally{busy=false;enable();}
});
test.addEventListener('click',async()=>{
 if(busy||!draft||tested)return;busy=true;enable();say('Running actual upstream requests. A failed tool blocks this wizard from publishing…');
 try{
  const response=await api('/api/servers/'+encodeURIComponent(draft.server.id));
  const tools=response.tools||[];
  if(!tools.length)throw Error('NO_TOOLS_ON_DRAFT');
  const receipts=[];
  for(const tool of tools){
   const started=Date.now();
   const result=await api('/api/tools/'+encodeURIComponent(tool.id)+'/test',jsonBody({args:draft.sampleArgs}));
   if(result.ok!==true)throw Error(tool.name+' FAILED');
   receipts.push(tool.name+' PASS · '+result.duration_ms+' ms · actual upstream response received');
   if(Date.now()-started>30000)throw Error('SLOW_UPSTREAM_TEST');
  }
  tested=true;
  say(receipts.join('\n')+'\nAll draft tools passed. You may now explicitly publish the tested version.');
 }catch(e){tested=false;say('Test did not pass: '+e.message+'\nNo publish was requested. You can retry or inspect the draft in Studio.');}
 finally{busy=false;enable();}
});
publish.addEventListener('click',async()=>{
 if(busy||!draft||!tested)return;busy=true;enable();say('Publishing the tested draft…');
 try{
  const result=await api('/api/servers/'+encodeURIComponent(draft.server.id)+'/publish',jsonBody({visibility:'public'}));
  if(!result.endpoint)throw Error('PUBLISHED_ENDPOINT_MISSING');
  $('launch-output').style.display='block';
  $('launch-endpoint').textContent=result.endpoint;
  const slug=draft.server.slug,links=$('launch-links');links.replaceChildren(
    anchor('Install in an MCP client','/connect?server='+encodeURIComponent(slug)),
    anchor('Integration Passport','/passport?server='+encodeURIComponent(slug)),
    anchor('MCP Doctor','/doctor?server='+encodeURIComponent(slug))
  );
  say('Published revision '+result.published_revision+' is live. Independent client usage is a separate checkpoint; open your installation guide and invoke a real tool.');
  draft=null;tested=false;
 }catch(e){say('Publish was not confirmed: '+e.message+'. Check Studio before retrying.');}
 finally{busy=false;enable();}
});
bootstrap();
const engineer={plan:null,input:null,draft:null,tools:[],tested:null,busy:false,ai:null};
const eStatus=(id,message)=>{$(id).textContent=message};
const eChoice=()=>[...document.querySelectorAll('[data-engineer-choice]:checked')].map(x=>x.value);
const eEnable=()=>{
 $('engineer-build').disabled=engineer.busy||!engineer.plan||!eChoice().length;
 $('engineer-test').disabled=engineer.busy||!engineer.draft||!engineer.tools.length;
 $('engineer-publish').disabled=engineer.busy||!engineer.tested;
 $('engineer-ai').disabled=engineer.busy||!engineer.plan;
 $('engineer-auto').disabled=engineer.busy||!engineer.ai||!engineer.ai.checks.every(c=>c.ready)||JSON.stringify(eChoice().slice().sort())!==JSON.stringify(engineer.ai.checks.map(c=>c.name).sort());
};
const eRun=async(id,work)=>{
 if(engineer.busy)return;engineer.busy=true;eEnable();
 try{await work()}catch(e){eStatus(id,e.message)}finally{engineer.busy=false;eEnable()}
};
async function eLoadDrafts(){
 try{
 const d=await api('/api/servers'),select=$('engineer-existing'),current=select.value;
 select.replaceChildren(new Option('Create a new draft',''));
 for(const s of d.servers.filter(s=>s.status==='draft'&&s.visibility==='private'))select.append(new Option(s.name,s.id));
 if([...select.options].some(o=>o.value===current))select.value=current;
 }catch{}
}
const contract=tools=>JSON.stringify(tools.map(t=>({id:t.id,name:t.name,method:t.method,url:t.url,params:t.params,write_policy:t.write_policy})));
$('engineer-source').addEventListener('submit',e=>{
 e.preventDefault();void eRun('engineer-plan',async()=>{
  const fields=new FormData(e.target);
  const input={baseUrl:String(fields.get('baseUrl')).trim()},source=String(fields.get('spec_url')).trim(),doc=String(fields.get('document_text')).trim();
  if(source)input.spec_url=source;if(doc)input.document_text=doc;
  engineer.plan=null;engineer.input=null;engineer.tested=null;engineer.ai=null;engineer.draft=null;engineer.tools=[];$('engineer-tests').replaceChildren();$('engineer-links').replaceChildren();
  $('engineer-tools').replaceChildren();
  eStatus('engineer-plan','Reading source specification…');
  const plan=await api('/api/openapi/plan',jsonBody(input));
  if(plan.source.spec_url)input.spec_url=plan.source.spec_url;
  engineer.plan=plan;engineer.input=input;
  const recommended=new Set(plan.recommendations.filter(r=>!r.manual_review).slice(0,3).map(r=>r.name));
  eStatus('engineer-plan',plan.tools.length+' supported GET operations · '+plan.write_candidates.length+' write candidates available in Studio.\nDeclared authentication: '+(plan.declared_authentication.map(x=>x.name+' ('+x.type+')').join(', ')||'none documented; not independently verified')+'\nSelect up to five operations.');
  for(const t of plan.tools){
   const row=document.createElement('label');row.className='launch-field';
   const check=document.createElement('input');check.type='checkbox';check.dataset.engineerChoice='true';check.value=t.name;check.checked=recommended.has(t.name);check.addEventListener('change',eEnable);
   row.append(check,document.createTextNode(' '+t.name+' — '+t.description));$('engineer-tools').append(row);
  }
  await eLoadDrafts();
 });
});
async function buildEngineer(){
 const selected=eChoice();if(!selected.length||selected.length>5)throw Error('Select one to five operations.');
 engineer.tested=null;engineer.tools=[];$('engineer-tests').replaceChildren();$('engineer-links').replaceChildren();
 let id=engineer.draft?.id||$('engineer-existing').value;
 if(!id){
  const host=new URL(engineer.plan.source.base_url).hostname;
  const suffix=crypto.randomUUID().slice(0,8);
  const created=await api('/api/servers',jsonBody({name:host.slice(0,75)+' integration',slug:'api-'+suffix,description:'Source-planned integration for '+host}));
  id=created.server.id;engineer.draft=created.server;
 }
 const d=await api('/api/servers/'+encodeURIComponent(id));
 if(d.server.status!=='draft')throw Error('Select an editable draft rather than a published server.');
 engineer.draft=d.server;
 await api('/api/servers/'+encodeURIComponent(id)+'/import-openapi',jsonBody({...engineer.input,selected_tool_names:selected,expected_preview_hash:engineer.plan.preview_sha256}));
 const observed=await api('/api/servers/'+encodeURIComponent(id));
 // Verify exact imported contracts, never treat an old same-named tool as the new source.
 const same=(a,b)=>a&&a.name===b.name&&a.url===b.url&&a.method==='GET'&&JSON.stringify(a.params.map(p=>[p.name,p.in,p.type,p.required]))===JSON.stringify(b.params.map(p=>[p.name,p.in,p.type,p.required]));
 const tools=selected.map(n=>observed.tools.find(t=>t.name===n));
 if(tools.some((t,i)=>!same(t,engineer.plan.tools.find(x=>x.name===selected[i]))))throw Error('Selected definitions differ from saved draft. Inspect in Studio; no tests or publication requested.');
 if(observed.tools.length!==selected.length)throw Error('The reused draft contains additional tools. Review all operations in Studio before publishing.');
 engineer.tools=tools;engineer.draft=observed.server;
 for(const t of tools){
  const label=document.createElement('label');label.className='launch-field';label.textContent=t.name+' — test arguments (JSON object)';
  const input=document.createElement('textarea');input.dataset.engineerArgs=t.id;input.value=JSON.stringify(engineer.ai?.checks.find(c=>c.name===t.name)?.args??{},null,2);input.rows=3;input.spellcheck=false;input.addEventListener('input',()=>{engineer.tested=null;eEnable()});label.append(input);$('engineer-tests').append(label)
 }
 $('engineer-links').append(anchor('Inspect or connect draft in Studio','/#studio'),anchor('Authorize provider','/oauth'),anchor('Verification Lab','/lab?id='+encodeURIComponent(id)));
 eStatus('engineer-result','Saved '+tools.length+' actual operation definitions. Configure upstream authorization if needed; supply test arguments and run checks.');
}
$('engineer-build').addEventListener('click',()=>void eRun('engineer-result',buildEngineer));
async function testEngineer(){
 engineer.tested=null;
 const id=engineer.draft.id;
 const before=await api('/api/servers/'+encodeURIComponent(id));
 if(contract(before.tools)!==contract(engineer.tools.slice().sort((a,b)=>a.name.localeCompare(b.name))))throw Error('Draft changed. Build or review it again.');
 const checks=engineer.tools.map(t=>({tool_id:t.id,args:JSON.parse(document.querySelector('[data-engineer-args="'+CSS.escape(t.id)+'"]').value)}));
 const result=await api('/api/lab/servers/'+encodeURIComponent(id)+'/checks',jsonBody({checks}));
 eStatus('engineer-result',result.results.map(r=>r.tool_name+' · '+r.outcome+' · '+r.contract_status+' · receipt '+r.id+(r.error_code?' · '+r.error_code:'')).join('\n'));
 if(result.all_passed)engineer.tested=contract(before.tools);
}
$('engineer-test').addEventListener('click',()=>void eRun('engineer-result',testEngineer));
$('engineer-ai').addEventListener('click',()=>void eRun('engineer-ai-result',async()=>{
 engineer.ai=null;
 const result=await api('/api/openapi/engineer-selection',jsonBody({source:engineer.input,expected_preview_hash:engineer.plan.preview_sha256,goal:$('engineer-goal').value,fixtures:JSON.parse($('engineer-fixtures').value)}));
 if(result.source_sha256!==engineer.plan.preview_sha256)throw Error('SOURCE_PLAN_CHANGED_REPREVIEW');
 engineer.ai=result;
 const selected=new Set(result.checks.map(c=>c.name));for(const c of document.querySelectorAll('[data-engineer-choice]'))c.checked=selected.has(c.value);
 eStatus('engineer-ai-result',result.checks.map(c=>c.name+' · '+c.validation+(c.missing.length?' · missing '+c.missing.join(', '):'')).join('\n')+'\nModel: '+result.generation.model+' · provider: '+result.generation.provider+' · no operations executed yet.');
}));
for(const id of ['engineer-goal','engineer-fixtures'])$(id).addEventListener('input',()=>{engineer.ai=null;engineer.tested=null;eEnable()});
$('engineer-auto').addEventListener('click',()=>void eRun('engineer-result',async()=>{if(!engineer.ai?.checks.every(c=>c.ready))throw Error('VALID_TEST_FIXTURES_REQUIRED');await buildEngineer();await testEngineer()}));
$('engineer-publish').addEventListener('click',()=>void eRun('engineer-result',async()=>{
 const id=engineer.draft.id;
 const d=await api('/api/servers/'+encodeURIComponent(id));
 if(!engineer.tested||engineer.tested!==contract(d.tools)||d.server.status!=='draft')throw Error('Draft changed since the source checks. Test the current definitions.');
 const p=await api('/api/servers/'+encodeURIComponent(id)+'/publish',jsonBody({visibility:'private'}));
 if(!p.endpoint)throw Error('Publication not confirmed.');
 engineer.tested=null;
 $('engineer-links').replaceChildren(anchor('Private connection settings','/#studio'),anchor('Evidence and repair','/lab?id='+encodeURIComponent(id)),anchor('Native AI workspace','/chat'));
 eStatus('engineer-result','Private endpoint published: '+p.endpoint+'\nRevision '+p.published_revision+'. Independent named-client invocation remains to be verified.');
 engineer.draft=null;engineer.tools=[];await eLoadDrafts();
}));
$('engineer-existing').addEventListener('change',()=>{engineer.draft=null;engineer.tools=[];engineer.tested=null;$('engineer-tests').replaceChildren();eEnable()});
void eLoadDrafts();

const remoteForm=$('external-source-form'),remoteButton=$('external-import');
let remoteContract=null,remoteInput=null,remoteBusy=false;
const remoteStatus=message=>{$('external-status').textContent=message};
const remoteSelection=()=>[...$('external-catalog').querySelectorAll('input:checked')].map(x=>x.value);
const remoteEnable=()=>{remoteButton.disabled=remoteBusy||!remoteContract||!remoteSelection().length;remoteForm.querySelector('button').disabled=remoteBusy};
function resetRemote(){remoteContract=null;remoteInput=null;$('external-catalog').replaceChildren();remoteEnable()}
remoteForm.addEventListener('input',event=>{if(event.target!==remoteForm.elements.api_key)resetRemote()});
remoteForm.elements.auth_kind.addEventListener('change',()=>{$('external-key-label').hidden=remoteForm.elements.auth_kind.value!=='bearer';$('external-provider-label').hidden=remoteForm.elements.auth_kind.value!=='oauth';remoteForm.elements.api_key.value='';resetRemote()});
async function remoteInventory(){
 try{
  const r=await api('/api/external-mcp');const root=$('external-sources');root.replaceChildren();
  for(const s of r.sources){
   const row=document.createElement('div');row.textContent=s.name+' · '+s.tools.length+' selected operations · '+s.auth_kind+' ';
   if(s.auth_kind==='bearer'){
    const form=document.createElement('form');form.method='post';
    const label=document.createElement('label');
    label.textContent='Replace bearer credential (version '+s.credential_version+') ';
    const key=document.createElement('input');
    key.type='password';key.autocomplete='off';key.required=true;key.maxLength=6000;label.append(key);
    const save=document.createElement('button');
    save.className='launch-button secondary';save.textContent='Validate and replace';form.append(label,save);
    form.onsubmit=event=>{
     event.preventDefault();save.disabled=true;
     const request=jsonBody({api_key:key.value,credential_version:s.credential_version});
     key.value='';
     void (async()=>{
      try{
       await api('/api/external-mcp/'+encodeURIComponent(s.id)+'/credential',{...request,method:'PATCH'});
       await remoteInventory();remoteStatus('Replacement credential validated against the selected tool catalog.');
      }catch(e){remoteStatus(e.message)}finally{save.disabled=false}
     })();
    };
    row.append(form);
   }
   const remove=document.createElement('button');remove.type='button';remove.className='launch-button secondary';remove.textContent='Disconnect';remove.onclick=async()=>{try{await api('/api/external-mcp/'+encodeURIComponent(s.id),{method:'DELETE'});await remoteInventory();remoteStatus('Source disconnected from Chat, Agents and Workflows.')}catch(e){remoteStatus(e.message)}};row.append(remove);root.append(row);
  }
  if(!r.sources.length)root.textContent='No imported sources.';
 }catch(e){$('external-sources').textContent='Sign in to manage imported sources.'}
}
async function remoteAction(work){if(remoteBusy)return;remoteBusy=true;remoteEnable();try{await work()}catch(e){remoteStatus(e.message)}finally{remoteBusy=false;remoteEnable()}}
remoteForm.onsubmit=e=>{e.preventDefault();void remoteAction(async()=>{
 resetRemote();
 const values=new FormData(remoteForm),input={name:String(values.get('name')).trim(),endpoint:String(values.get('endpoint')).trim(),auth_kind:String(values.get('auth_kind'))};
 if(input.auth_kind==='bearer')input.api_key=String(values.get('api_key'));if(input.auth_kind==='oauth')input.provider=String(values.get('provider'));
 remoteStatus('Negotiating MCP and reading the actual catalog…');
 const request=jsonBody(input);
 remoteForm.elements.api_key.value='';
 const result=await api('/api/external-mcp',request);remoteContract=result.contract;
 // Keep only nonsecret input metadata; read the credential again from the current form at save.
 const {api_key,...metadata}=input;remoteInput=metadata;
 for(const tool of result.tools){
  const label=document.createElement('label');label.className='launch-field';const check=document.createElement('input');check.type='checkbox';check.value=tool.name;check.onchange=remoteEnable;label.append(check,document.createTextNode(' '+tool.name+' — '+tool.description));$('external-catalog').append(label);
 }
 remoteStatus(result.tools.length+' compatible annotated read operations discovered. Select the operations you authorize.'+
  (metadata.auth_kind==='bearer'?' Re-enter the bearer credential to save.':''));
})};
remoteButton.onclick=()=>void remoteAction(async()=>{
 const selected=remoteSelection();if(!remoteInput||!remoteContract||!selected.length||selected.length>20)throw Error('Select one to twenty authorized reads.');
 const payload={...remoteInput,selected_tools:selected,expected_contract:remoteContract};
 if(payload.auth_kind==='bearer'){
  payload.api_key=remoteForm.elements.api_key.value;
  if(!payload.api_key)throw Error('Re-enter the bearer credential to save the connection.');
 }
 const request=jsonBody(payload);
 remoteForm.elements.api_key.value='';
 const result=await api('/api/external-mcp',request);
 resetRemote();await remoteInventory();
 remoteStatus('Imported '+result.tools.length+' operations into existing Chat, Agents and Workflows. Execute a real read to establish an invocation result.');
});
void (async()=>{try{const result=await api('/api/oauth/providers');for(const p of result.providers.filter(x=>x.connected))remoteForm.elements.provider.append(new Option(p.name+' · '+p.api_host,p.id))}catch{}await remoteInventory()})();

const reviewRefresh=$('secure-review-refresh');
const reviewRequests=$('secure-review-requests');
const reviewStatus=$('secure-review-status');
const reviewPath='/api/secure-access/v1/review';

async function loadSecureReviews(){
 reviewRefresh.disabled=true;
 reviewStatus.textContent='Loading requests…';
 try{
  const {approvals}=await api(reviewPath);
  reviewRequests.replaceChildren();
  for(const request of approvals){
   const binding=request.binding, panel=document.createElement('article'), title=document.createElement('h3');
   title.textContent=binding.operation;
   const context=document.createElement('dl');
   for(const [label,value] of [
    ['Workflow',binding.workflow_id],['Project',binding.project_id],['Workload',binding.workload_id],
    ['Connection',binding.source_id],['Revision',binding.source_revision],['Expires',new Date(request.expires_at).toLocaleString()]
   ]){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=label;dd.textContent=value;context.append(dt,dd);
   }
   const form=document.createElement('form'),label=document.createElement('label'),digest=document.createElement('input');
   form.method='post';
   label.textContent='Binding digest from your trusted workflow view ';
   digest.required=true;digest.autocomplete='off';digest.pattern='[a-f0-9]{64}';digest.maxLength=64;
   label.append(digest);
   const approve=document.createElement('button'),deny=document.createElement('button');
   approve.textContent='Approve once';approve.className='launch-button secondary';approve.type='submit';
   deny.textContent='Deny';deny.className='launch-button secondary';deny.type='button';
   async function decision(choice,value){
    approve.disabled=deny.disabled=true;
    try{
     await api(reviewPath+'/'+encodeURIComponent(binding.request_id),jsonBody({decision:choice,binding_sha256:value}));
     await loadSecureReviews();
     reviewStatus.textContent=choice==='approve'?'Request approved.':'Request denied.';
    }catch(e){reviewStatus.textContent=e.message}
    finally{approve.disabled=deny.disabled=false}
   }
   form.onsubmit=event=>{event.preventDefault();void decision('approve',digest.value)};
   deny.onclick=()=>void decision('deny',request.binding_sha256);
   form.append(label,approve,deny);
   panel.append(title,context,form);reviewRequests.append(panel);
  }
  reviewStatus.textContent=approvals.length?'Review the operation and workflow before approving.':'No pending requests.';
 }catch{reviewStatus.textContent='Sign in to Foundry to review secure access requests.'}
 finally{reviewRefresh.disabled=false}
}

reviewRefresh.onclick=()=>void loadSecureReviews();
if(location.hash==='#secure-access-review')void loadSecureReviews();
