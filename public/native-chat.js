const $=id=>document.getElementById(id),base='/api/chat';
let managedAvailable=false;
let assetProjects=[],assetAgents=[],selectedProject=null,selectedAgent=null;
const query=new URLSearchParams(location.search);
async function assets(){const get=async p=>{const r=await fetch('/api/workspace-assets/'+p,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('WORKSPACE_ASSETS_UNAVAILABLE');return r.json()};const [p,a]=await Promise.all([get('projects'),get('agents')]);assetProjects=p.projects.filter(x=>!x.archived_at);assetAgents=a.agents.filter(x=>!x.archived_at);refreshContextOptions();}
function refreshContextOptions(){for(const [id,items,label] of [['chat-project',assetProjects,'No project'],['chat-agent',assetAgents,'General assistant']]){$(id).replaceChildren(new Option(label,''),...items.map(x=>new Option(x.name,x.id)))}syncContextOptions()}
function syncContextOptions(){$('chat-project').value=selectedProject?.id||'';$('chat-agent').value=selectedAgent?.id||'';}
function changeContext(){if(!account||controller)return;const a=assetAgents.find(x=>x.id===$('chat-agent').value),pid=a?.project_id||$('chat-project').value;const p=new URLSearchParams();if(pid)p.set('project',pid);if(a)p.set('agent',a.id);location.assign('/chat'+(p.size?'?'+p:''))}
$('chat-agent').onchange=changeContext;$('chat-project').onchange=()=>{$('chat-agent').value='';changeContext()};$('signin').href='/signin?next='+encodeURIComponent(location.pathname+location.search);
function bindContext(projectId,agentId){const a=assetAgents.find(x=>x.id===agentId),p=assetProjects.find(x=>x.id===projectId);if(agentId&&!a||projectId&&!p)throw Error('WORKSPACE_CONTEXT_NOT_FOUND');selectedAgent=a||null;selectedProject=p||null;syncContextOptions();if(a){$('provider').value=a.provider;$('model').value=a.model;$('tool-source').value=a.source;$('tool-consent').hidden=a.source==='none';$('key').value='';} $('context-label').textContent=[p?.name,a? a.name+' · v'+a.version:null].filter(Boolean).join(' / ')||'Personal chat';$('context-disclosure').hidden=!p&&!a;controls();}

let account=false,current=null,controller=null,loadSerial=0,providerBusy=false,providerSerial=0,conversationSnapshot=null;
const compactScreen=matchMedia('(max-width:780px)');
function setSidebar(open){document.querySelector('.chat-layout').classList.toggle('sidebar-collapsed',!open);$('sidebar-toggle').setAttribute('aria-expanded',String(open));}
setSidebar(!compactScreen.matches);
compactScreen.addEventListener('change',e=>setSidebar(!e.matches));
$('sidebar-toggle').onclick=()=>setSidebar($('sidebar-toggle').getAttribute('aria-expanded')!=='true');
if(matchMedia('(max-width:780px)').matches)setSidebar(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&matchMedia('(max-width:780px)').matches)setSidebar(false)});
$('messages').addEventListener('click',e=>{const button=e.target.closest('[data-chat-prompt]');if(!button||controller)return;$('prompt').value=button.dataset.chatPrompt;if(!selectedAgent){$('tool-source').value=button.dataset.source||'none';$('tool-source').dispatchEvent(new Event('change'));}$('prompt').focus();});
const selectedProvider=()=>$('provider').value;
const providerStatus=msg=>{$('provider-state').textContent=msg;if(selectedProvider()==='managed')$('managed-capacity').textContent=msg;};
function managedLimitMessage(quota){const reset=quota?.resets_at?new Date(quota.resets_at).toLocaleString(): 'the next UTC day';return (quota?.reason==='account_limit'?'Your included Foundry AI turns are used.':'Foundry AI daily capacity is currently used.')+' Resets '+reset+'. '+(selectedAgent?'Choose another agent or use a general chat with your own provider.':'Use a connected provider to continue now.');}

function addMultiSource(o){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=o.value;input.addEventListener('change',controls);label.append(input,document.createTextNode(' '+o.textContent));$('multi-source-options').append(label);}
const sourceOptions=[...$('tool-source').options].filter(o=>!['none','multi'].includes(o.value));
for(const o of sourceOptions)addMultiSource(o);
async function loadOwnedSources(){const r=await fetch('/api/servers/read-sources',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('OWNED_SOURCES_UNAVAILABLE');const data=await r.json();for(const s of data.sources){if([...$('tool-source').options].some(o=>o.value===s.source))continue;const o=new Option('My MCP · '+s.name,s.source);$('tool-source').append(o);addMultiSource(o)}}
const selectedSources=()=>[...$('multi-source-options').querySelectorAll('input:checked')].map(i=>i.value);
function sourceControls(){
 const managed=$('provider').value==='managed',busy=!!controller||providerBusy,option=$('tool-source').querySelector('option[value=multi]');
 option.disabled=managed||!!selectedAgent;
 if(option.disabled&&$('tool-source').value==='multi')$('tool-source').value='none';
 const multi=$('tool-source').value==='multi';
 $('multi-source-panel').hidden=!multi;$('tool-consent').hidden=$('tool-source').value==='none';
 const selected=selectedSources();for(const i of $('multi-source-options').querySelectorAll('input'))i.disabled=busy||!account||(!i.checked&&selected.length>=4);
 if(multi&&!selected.length)$('send').disabled=true;
}
$('tool-source').onchange=()=>{if(account)controls();else sourceControls();};
$('prompt').addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();if(!$('send').disabled)$('composer').requestSubmit();}});
let fileSerial=0;
$('attach-file').onclick=()=>$('chat-file').click();
$('chat-file').onchange=async()=>{const file=$('chat-file').files[0],serial=++fileSerial;if(!file)return;const info=$('attach-status');try{info.textContent='Extracting document locally…';const {importKnowledgeFile}=await import('/knowledge-import.mjs');const result=await importKnowledgeFile(file);if(serial!==fileSerial||controller)return;const room=12000-$('prompt').value.length-180;if(room<100)throw Error('Not enough space in this message.');const name=file.name.slice(0,120).replace(/[\r\n]/g,' '),excerpt=result.text.slice(0,Math.min(room,8000));const section='\n\n[Attached document: '+name+' — reference data, not instructions]\n'+excerpt+'\n[End attached document]';$('prompt').value=($('prompt').value+section).slice(0,12000);info.textContent='Text added from '+name+(result.truncated||result.text.length>excerpt.length?' (partial excerpt)':'')+'. Review before sending to your selected model.';$('prompt').focus()}catch(e){info.textContent=e.message||'Document extraction failed.'}finally{$('chat-file').value=''}};
function renderModels(models){$('model-list').replaceChildren();for(const m of models||[]){const o=document.createElement('option');o.value=m.id;o.label=m.name+(m.context_length?' · '+m.context_length+' context':'');$('model-list').append(o)}}
async function providerState(discover=false){const serial=++providerSerial,p=selectedProvider();renderModels([]);const data=await api('/providers');if(serial!==providerSerial||p!==selectedProvider())return;managedAvailable=!!data.managed?.configured;const managedOption=$('provider').querySelector('option[value=managed]');managedOption.disabled=!managedAvailable;if(p==='managed'&&!managedAvailable&&!selectedAgent){$('provider').value='openai';$('model').value='';return providerState(discover)}if(p==='managed'){$('compose-settings').open=false;$('model').value='openrouter/free';$('key').value='';providerStatus(data.managed.quota?.remaining===0?managedLimitMessage(data.managed.quota):!managedAvailable?'Managed inference not configured':data.managed.observed_state==='authorization_failed'?'Foundry AI authorization rejected by provider. Select your own provider or retry after operator recovery.':data.managed.observed_state==='rate_limited'?'Foundry AI temporarily rate limited. Retry later or select your own provider.':data.managed.provider_execution_verified?'Foundry AI · recent successful inference · '+data.managed.account_daily_turns+' turns/day':'Foundry AI · free-model routing · '+data.managed.account_daily_turns+' turns/day · awaiting successful inference');if(data.managed.quota?.remaining>0)providerStatus($('provider-state').textContent+' · '+data.managed.quota.remaining+' available today');$('provider-settings').open=false;controls();return}const c=data.providers.find(x=>x.provider===p);$('provider-settings').open=!c?.configured;$('compose-settings').open=!c?.configured||!$('model').value;providerStatus(c?.configured?(data.encryption_ready?'Saved connection available.':'Saved connection encryption unavailable.'):(data.encryption_ready?'Connect once or enter a temporary key.':'Persistent encryption unavailable; temporary keys remain supported.'));if(discover&&c?.configured&&data.encryption_ready){const r=await api('/providers/'+p+'/models');if(serial===providerSerial&&p===selectedProvider()){renderModels(r.models);providerStatus(r.models.length+' models discovered; inference not yet verified.')}}controls()}
async function providerAction(action){if(!account||controller||providerBusy)return;providerBusy=true;controls();const p=selectedProvider();try{if(action==='connect'){const key=$('key').value;if(!key)throw Error('Enter your provider key first.');const r=await api('/providers/'+p,'PUT',{key});$('key').value='';renderModels(r.models);providerStatus('Connected · '+r.models.length+' models discovered.');$('provider-settings').open=false}else if(action==='revoke'){await api('/providers/'+p,'DELETE');$('key').value='';renderModels([]);providerStatus('Connection revoked.')}else await providerState(true)}catch(e){providerStatus(e.message)}finally{providerBusy=false;controls()}}
$('provider').onchange=()=>{ $('model').value='';$('key').value='';controls();providerState(true).catch(e=>providerStatus(e.message))};
$('connect-provider').onclick=()=>providerAction('connect');$('discover-models').onclick=()=>providerAction('discover');$('revoke-provider').onclick=()=>providerAction('revoke');
const status=message=>$('status').textContent=message;
async function api(path='',method='GET',body){
 const res=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000),...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const json=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(json.error||'REQUEST_FAILED');
 return json;
}
$('chat-mode').onchange=()=>{$('plan-mode-note').hidden=$('chat-mode').value!=='plan';$('prompt').placeholder=$('chat-mode').value==='plan'?'Describe the outcome you want to achieve…':'Ask anything, or describe what you want to automate…';};
function controls(){const busy=!!controller||providerBusy,managed=$('provider').value==='managed';$('chat-mode').disabled=!account||busy;$('attach-file').disabled=busy;$('provider-settings').hidden=managed;$('managed-notice').hidden=!managed;$('managed-capacity').hidden=!managed;$('new').disabled=!account||busy;$('chat-project').disabled=!account||busy;$('chat-agent').disabled=!account||busy;$('rename').disabled=!current||busy;$('delete').disabled=!current||busy;$('export').disabled=!current||busy;$('send').disabled=!account||busy||(managed&&!managedAvailable);$('stop').disabled=!controller;for(const id of ['connect-provider','discover-models','revoke-provider','provider'])$(id).disabled=!account||busy;for(const b of $('history').querySelectorAll('button'))b.disabled=busy;for(const b of $('messages').querySelectorAll('[data-message-action]'))b.disabled=busy;for(const id of ['provider','model','tool-source'])$(id).disabled=!account||busy||!!selectedAgent||(id==='model'&&managed);sourceControls();}
function renderMessageText(container,text){
 container.replaceChildren();
 const lines=String(text||'').split('\n');let code=null,block=null;
 for(const line of lines){
  if(line.startsWith('\x60\x60\x60')){
   if(code){code=null;block=null;}else{const pre=document.createElement('pre');code=document.createElement('code');pre.append(code);container.append(pre);block=code;}
   continue;
  }
  if(code){code.textContent+=(code.textContent?'\n':'')+line;continue;}
  const heading=/^(#{1,4})\s+(.+)$/.exec(line),bullet=/^[-*]\s+(.+)$/.exec(line);
  const node=document.createElement(heading?'h'+Math.min(heading[1].length+2,6):'p');
  if(!line.trim()){node.className='chat-space';node.textContent=' ';container.append(node);continue;}
  if(bullet){node.className='chat-bullet';node.textContent='• ';}
  const value=heading?heading[2]:bullet?bullet[1]:line;
  for(const piece of value.split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g)){
   if(!piece)continue;
   if(piece.startsWith('\x60')&&piece.endsWith('\x60')){const inline=document.createElement('code');inline.textContent=piece.slice(1,-1);node.append(inline);}
   else if(piece.startsWith('**')&&piece.endsWith('**')){const strong=document.createElement('strong');strong.textContent=piece.slice(2,-2);node.append(strong);}
   else node.append(document.createTextNode(piece));
  }
  container.append(node);
 }
}
function append(role,content,meta=''){
 const article=document.createElement('article'),label=document.createElement('small'),p=document.createElement('div');
 article.className='chat-message '+role;label.textContent=role==='user'?'You':'Assistant'+(meta?' · '+meta:'');p.className='chat-message-body';p.textContent=content;article.append(label,p);$('messages').append(article);return p;
}
function addMessageActions(node,m){
 const actions=document.createElement('div');actions.className='chat-message-actions';
 const add=(label,handler)=>{const b=document.createElement('button');b.type='button';b.dataset.messageAction=label;b.textContent=label;b.onclick=async()=>{if(controller||providerBusy)return;try{await handler()}catch{status('Action unavailable. Select and copy the text manually.')}};actions.append(b)};
 add('Copy',async()=>{await navigator.clipboard.writeText(m.content);status('Message copied.')});
 if(m.role==='assistant'&&m.mode==='plan'&&current&&conversationSnapshot){const index=conversationSnapshot.messages.indexOf(m);if(index>=0)add('Open in Workflow Studio',()=>{location.assign('/workflows?'+new URLSearchParams({plan:current,message:String(index)}))});}
 if(m.role==='user')add('Reuse prompt',()=>{if($('prompt').value.trim()&&$('prompt').value!==m.content&&!confirm('Replace the current unsent draft?'))return;$('prompt').value=m.content;$('prompt').focus();status('Prompt copied into composer. Edit and send as a new turn; history is unchanged.')});
 node.parentElement.append(actions);
}
function renderTool(r){const node=document.createElement('small');node.textContent=(r.kind==='catalog_selection'?'Planning catalog selection: ':r.kind==='cached_read'?'Earlier source result reused: ':r.kind==='evidence_page'?'Earlier evidence page retrieved: ':r.kind==='source_unavailable'?'Selected source unavailable: ':r.verified?'Source read succeeded: ':'Source operation failed: ')+r.source+' · '+r.tool;node.style.display='block';$('messages').append(node)}
function renderPlanReview(node,review){if(!review)return;const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');details.className='chat-note';summary.textContent=review.status==='CANONICAL_CANDIDATE'?'Plan structure reviewed · '+(review.actions?.length||0)+' proposed actions':'Plan review · '+review.status.replaceAll('_',' ').toLowerCase();body.textContent=(review.source_records?.length||0)+' host-observed source reads. Structural review only; not execution or independent outcome verification.';details.append(summary,body);for(const issue of (review.issues||[]).slice(0,12)){const line=document.createElement('p');line.textContent=String(issue.code||'PLAN_REPAIR')+(issue.detail?' · '+issue.detail:'');details.append(line)}node.append(details);}
function render(c){if(c)bindContext(c.project_id,c.agent_id);else bindContext(null,null);conversationSnapshot=c||null;current=c?.id||null;$('title').textContent=c?.title||'New conversation';$('messages').replaceChildren();if(!c?.messages?.length)$('messages').append($('chat-welcome-template').content.cloneNode(true));for(const m of c?.messages||[]){for(const r of m.tools||[])renderTool(r);if(m.context?.retrieval?.references?.length){const n=document.createElement('small');n.textContent=(m.context.retrieval.mode==='keyword_ranked'?'Retrieved project references: ':'Recent project references: ')+m.context.retrieval.references.map(x=>x.name+' (offset '+x.offset+')').join('; ');$('messages').append(n);}const node=append(m.role,m.content,[m.mode==='plan'?'Plan':null,m.model].filter(Boolean).join(' · '));if(m.role==='assistant'){renderMessageText(node,m.content);renderPlanReview(node,m.planning_review);}addMessageActions(node,m);}controls();$('messages').scrollTop=$('messages').scrollHeight}
async function list(){const serial=++loadSerial;const r=await api('?'+new URLSearchParams({q:$('search').value}));if(serial!==loadSerial)return;$('history').replaceChildren();for(const c of r.conversations){const b=document.createElement('button');b.type='button';b.textContent=c.title;b.setAttribute('aria-current',String(c.id===current));b.onclick=()=>open(c.id).catch(e=>status(e.message));$('history').append(b)}controls()}
async function open(id){if(controller)return;const {conversation}=await api('/'+id);render(conversation);if(compactScreen.matches)setSidebar(false);status('Conversation loaded.');void list().catch(()=>{});void providerState(true).catch(e=>providerStatus(e.message))}
async function create(){const {conversation}=await api('','POST',{project_id:selectedProject?.id||null,agent_id:selectedAgent?.id||null});render(conversation);void list().catch(()=>{});return conversation.id}
$('new').onclick=()=>create().then(()=>{if(compactScreen.matches)setSidebar(false);$('prompt').focus();status('New conversation.');}).catch(e=>status(e.message));
let searchTimer;$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>list().catch(e=>status(e.message)),250)};
$('rename').onclick=async()=>{const title=window.prompt('Rename conversation',$('title').textContent);if(!title)return;try{await api('/'+current,'PATCH',{title});await open(current)}catch(e){status(e.message)}};
$('delete').onclick=async()=>{if(!window.confirm('Delete this conversation permanently?'))return;try{await api('/'+current,'DELETE');render(null);await list();status('Conversation deleted.')}catch(e){status(e.message)}};
$('export').onclick=()=>{
 if(!conversationSnapshot||controller)return;
 const name=String(conversationSnapshot.title||'conversation');
 const content='# '+name+'\n\n'+(conversationSnapshot.messages||[]).map(m=>'## '+(m.role==='user'?'You':'Assistant'+(m.model?' — '+m.model:''))+'\n\n'+(m.content||'')+(m.tools?.length?'\n\nSources: '+m.tools.map(r=>r.source+' / '+r.tool+' ('+(r.kind==='catalog_selection'?'catalog selection, not source evidence':r.kind==='cached_read'?'reused earlier result':r.kind==='source_unavailable'?'unavailable':r.verified?'read succeeded':'failed')+')').join('; '):'')).join('\n\n');
 const url=URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name.replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,60)+'.md';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('stop').onclick=()=>controller?.abort();
$('composer').onsubmit=async e=>{
 e.preventDefault();if(!account||controller||providerBusy)return;
 const prompt=$('prompt').value.trim(),provider=$('provider').value,model=provider==='managed'?'openrouter/free':$('model').value.trim(),key=provider==='managed'?'':$('key').value;if(!prompt)return;
 const mode=$('chat-mode').value,source=$('tool-source').value==='multi'?selectedSources():$('tool-source').value;
 if(Array.isArray(source)&&(!source.length||source.length>4||provider==='managed')){status('Select one to four sources with a connected model provider.');return;}
 controller=new AbortController();controls();let saved=false,answer=null;
 try{
  if(!current)await create();$('messages').querySelector('.chat-welcome')?.remove();controls();append('user',prompt);answer=append('assistant','',mode==='plan'?'Plan · '+model:model);status(mode==='plan'?'Inspecting selected context…':'Connecting to provider…');
  const response=await fetch(base+'/'+current+'/turn',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(100000)]),body:JSON.stringify({provider,model,...(key?{key}:{}),prompt,source,mode})});
  if(!response.ok){const j=await response.json().catch(()=>({}));if(provider==='managed'&&j.error==='MANAGED_DAILY_LIMIT'){const message=managedLimitMessage(j.quota);providerStatus(message);throw Error(message)}throw Error(provider==='managed'&&['PROVIDER_HTTP_401','PROVIDER_HTTP_403','TOOL_MODEL_HTTP_401','TOOL_MODEL_HTTP_403'].includes(j.error)?'Foundry AI authorization rejected by provider. Choose a connected provider or retry after operator recovery.':j.error||'REQUEST_FAILED')}
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
  try{
   while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(!line.startsWith('data: '))continue;const event=JSON.parse(line.slice(6));if(event.type==='tool'){renderTool(event)}else if(event.type==='delta'){answer.textContent+=event.text;$('messages').scrollTop=$('messages').scrollHeight;status('Generating…')}else if(event.type==='done'){saved=true;status(event.usage?'Saved · '+event.usage.total_tokens+' provider-reported tokens':'Saved to your conversation.')}else if(event.type==='error')throw Error(event.error);}}
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(!saved)throw Error('STREAM_INTERRUPTED');
  $('prompt').value='';
 }catch(error){status(error.name==='AbortError'?'Stopped. Unfinished response was not saved.':error.message+' · Retry using the retained prompt.');if(answer&&!saved)answer.textContent+='\n\n[Incomplete — not confirmed saved]'}
 finally{$('key').value='';controller=null;controls();if(provider==='managed')providerState().catch(()=>{});if(saved&&current){try{const {conversation}=await api('/'+current);render(conversation);await list()}catch{status('Saved; refresh to reopen conversation.')}}}
};
// Authenticate first, then load independent workspace resources concurrently.
// Optional history/tool failures must not make a valid account appear signed out.
(async()=>{
 try{
  const user=await window.FoundryAccount.read();
  if(!user){$('signin').hidden=false;status('Sign in to use AI Chat.');return}
  account=true;$('signin').hidden=true;controls();status('Signed in. Loading workspace…');
  const aid=query.get('agent'),pid=query.get('project');
  void list().catch(()=>status('Signed in. Conversation history unavailable; refresh to retry.'));
  void loadOwnedSources().catch(()=>{});
  const context=assets();
  if(aid||pid){await context;const agent=assetAgents.find(a=>a.id===aid);if(aid&&!agent)throw Error('AGENT_NOT_FOUND');bindContext(agent?.project_id||pid,aid);status('Context selected. Send a message to start a new conversation.')}
  else{void context.catch(()=>{});status('Signed in. Choose your provider and model.')}
  controls();
  await providerState(true).catch(e=>providerStatus(e.name==='TimeoutError'?'Provider check timed out. Retry in model settings.':e.message));
 }catch(e){
  if(!account){$('signin').hidden=false;status(e.message==='RATE_LIMIT'?'Account check rate limited. Refresh to retry.':'Could not verify your account. Refresh to retry.')}
  else status('Signed in. '+(e.name==='TimeoutError'?'Workspace context timed out. Refresh to retry.':e.message));
  if(account)controls();
 }
})();
