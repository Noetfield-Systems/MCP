const $=id=>document.getElementById(id),base='/api/chat';
let account=false,current=null,controller=null,loadSerial=0;
const status=message=>$('status').textContent=message;
async function api(path='',method='GET',body){
 const res=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const json=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(json.error||'REQUEST_FAILED');
 return json;
}
function controls(){const busy=!!controller;$('new').disabled=!account||busy;$('rename').disabled=!current||busy;$('delete').disabled=!current||busy;$('send').disabled=!account||busy;$('stop').disabled=!busy;for(const b of $('history').querySelectorAll('button'))b.disabled=busy}
function append(role,content,meta=''){
 const article=document.createElement('article'),label=document.createElement('small'),p=document.createElement('p');
 article.className='chat-message '+role;label.textContent=role==='user'?'You':'Assistant'+(meta?' · '+meta:'');p.textContent=content;article.append(label,p);$('messages').append(article);return p;
}
function render(c){current=c?.id||null;$('title').textContent=c?.title||'New conversation';$('messages').replaceChildren();for(const m of c?.messages||[])append(m.role,m.content,m.model||'');controls()}
async function list(){const serial=++loadSerial;const r=await api('?'+new URLSearchParams({q:$('search').value}));if(serial!==loadSerial)return;$('history').replaceChildren();for(const c of r.conversations){const b=document.createElement('button');b.type='button';b.textContent=c.title;b.setAttribute('aria-current',String(c.id===current));b.onclick=()=>open(c.id).catch(e=>status(e.message));$('history').append(b)}controls()}
async function open(id){if(controller)return;const {conversation}=await api('/'+id);render(conversation);await list();status('Conversation loaded.')}
async function create(){const {conversation}=await api('','POST',{});render(conversation);await list();return conversation.id}
$('new').onclick=()=>create().then(()=>status('New conversation.')).catch(e=>status(e.message));
$('search').oninput=()=>list().catch(e=>status(e.message));
$('rename').onclick=async()=>{const title=window.prompt('Rename conversation',$('title').textContent);if(!title)return;try{await api('/'+current,'PATCH',{title});await open(current)}catch(e){status(e.message)}};
$('delete').onclick=async()=>{if(!window.confirm('Delete this conversation permanently?'))return;try{await api('/'+current,'DELETE');render(null);await list();status('Conversation deleted.')}catch(e){status(e.message)}};
$('stop').onclick=()=>controller?.abort();
$('composer').onsubmit=async e=>{
 e.preventDefault();if(!account||controller)return;
 const prompt=$('prompt').value.trim(),provider=$('provider').value,model=$('model').value.trim(),key=$('key').value;if(!prompt)return;
 controller=new AbortController();controls();let saved=false,answer=null;
 try{
  if(!current)await create();controls();append('user',prompt);answer=append('assistant','',model);status('Connecting to provider…');
  const response=await fetch(base+'/'+current+'/turn',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({provider,model,key,prompt})});
  if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'REQUEST_FAILED')}
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
  try{
   while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(!line.startsWith('data: '))continue;const event=JSON.parse(line.slice(6));if(event.type==='delta'){answer.textContent+=event.text;status('Generating…')}else if(event.type==='done'){saved=true;status(event.usage?'Saved · '+event.usage.total_tokens+' provider-reported tokens':'Saved to your conversation.')}else if(event.type==='error')throw Error(event.error);}}
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(!saved)throw Error('STREAM_INTERRUPTED');
  $('prompt').value='';
 }catch(error){status(error.name==='AbortError'?'Stopped. Unfinished response was not saved.':error.message+' · Retry using the retained prompt.');if(answer&&!saved)answer.textContent+='\n\n[Incomplete — not confirmed saved]'}
 finally{$('key').value='';controller=null;controls();if(saved&&current){try{const {conversation}=await api('/'+current);render(conversation);await list()}catch{status('Saved; refresh to reopen conversation.')}}}
};
(async()=>{try{await list();account=true;controls();status('Ready. Choose your provider and model.')}catch(e){$('signin').hidden=false;status(e.message==='LOGIN_REQUIRED'||e.message==='SESSION_EXPIRED'?'Sign in to use AI Chat.':'Chat unavailable: '+e.message)}})();