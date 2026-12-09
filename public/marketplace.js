const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,options={}){const response=await fetch(path,{credentials:'same-origin',signal:AbortSignal.timeout(12000),...options});const data=await response.json();if(!response.ok)throw Error(data.error||'REQUEST_FAILED');return data;}
let listings=[],timer,requestVersion=0,detailVersion=0;
const initial=new URLSearchParams(location.search);
function syncFilters(){const u=new URL(location.href);for(const [k,v] of Object.entries({q:$('#market-query').value,category:$('#market-category').value,sort:$('#market-sort').value==='default'?'':$('#market-sort').value,review:$('#market-review').value,catalog:$('#curated-query').value,kind:curatedKind==='all'?'':curatedKind,topic:$('#curated-category').value})){if(v)u.searchParams.set(k,v);else u.searchParams.delete(k)}history.replaceState(null,'',u.pathname+u.search+u.hash)}
function directoryError(e){$('#market-list').setAttribute('aria-busy','false');$('#market-count').textContent='Directory unavailable: '+e.message;}
function card(x){return '<article class="market-card pq-directory-card"><div class="pq-directory-top"><span class="pq-server-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M7 7h2m-2 10h2"/></svg></span><span class="plan-type">COMMUNITY MCP</span></div><div class="market-card-top"><span>'+esc(x.category.replaceAll('-',' '))+'</span><span>'+(x.verified_at?'Independently reviewed':'Publisher submitted')+'</span></div><h3>'+esc(x.name)+'</h3><p>'+esc(x.tagline||x.description)+'</p><div class="market-card-footer"><small>'+esc(x.tools)+' source-backed GET tool(s)</small><button class="btn btn-outline btn-small" data-listing="'+esc(x.slug)+'">Inspect →</button></div></article>';}
async function refresh(){
 const version=++requestVersion;$('#market-list').setAttribute('aria-busy','true');
 const params=new URLSearchParams({view:'discover',q:$('#market-query').value,category:$('#market-category').value});
 const x=await api('/api/marketplace?'+params);if(version!==requestVersion)return;
 listings=x.listings;$('#market-list').setAttribute('aria-busy','false');
 renderListings();
}
function renderListings(){
 document.querySelectorAll('[data-fr-review]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.frReview===$('#market-review').value)));
 const review=$('#market-review').value;const sorted=listings.filter(x=>!review||(review==='reviewed'?!!x.verified_at:!x.verified_at)),sort=$('#market-sort').value;if(sort==='reviewed')sorted.sort((a,b)=>Number(!!b.verified_at)-Number(!!a.verified_at));else if(sort==='name')sorted.sort((a,b)=>String(a.name).localeCompare(String(b.name)));else if(sort==='tools')sorted.sort((a,b)=>(Number(b.tools)||0)-(Number(a.tools)||0));
 const groups=new Map();for(const item of sorted){const key=JSON.stringify([item.name.toLowerCase().trim(),item.description||'',item.category,item.tagline||'',Number(item.tools),!!item.verified_at]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}
 $('#market-count').textContent=groups.size+' matching listing groups · '+sorted.length+' individual listings';
 $('#market-list').innerHTML=groups.size?[...groups.values()].map(group=>{const html=card(group[0]);return group.length===1?html:html.replace('</article>','<details class="pq-variants"><summary>Inspect '+group.length+' listing variants</summary>'+group.map(x=>'<button type="button" data-listing="'+esc(x.slug)+'">'+esc(x.slug)+' ↗</button>').join('')+'</details></article>')}).join(''):'<div class="empty-state">No published integration matches yet. Builders can create and list the first working server.</div>';
}
async function load(){
 try{const x=await api('/api/marketplace');$('#market-category').innerHTML='<option value="">All categories</option>'+x.categories.map(c=>'<option value="'+esc(c)+'">'+esc(c.replaceAll('-',' '))+'</option>').join('');
 if(x.categories.includes(initial.get('category')))$('#market-category').value=initial.get('category');
 $('#market-pub-category').innerHTML=x.categories.map(c=>'<option value="'+esc(c)+'">'+esc(c.replaceAll('-',' '))+'</option>').join('');await refresh();}
 catch(e){$('#market-count').textContent='Directory unavailable: '+e.message;}
 try{const me=await api('/api/me');
 const servers=await api('/api/servers');const available=servers.servers.filter(s=>s.status==='published'&&s.visibility==='public');
 $('#market-signin').textContent='Signed in as '+me.account.email+'. '+available.length+' eligible server(s).';
 if(available.length){$('#market-myserver').innerHTML=available.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');$('#market-form').classList.remove('hidden');}
 else $('#market-publish-status').textContent='Publish at least one public server in Studio to create a marketplace listing.';}
 catch{$('#market-signin').innerHTML='To list your own integration, <a href="/#studio" class="fd-inline-link">sign in or create a workspace</a> first.';}
 const slug=new URLSearchParams(location.search).get('server');if(slug)showDetails(slug).catch(()=>{});
}
async function showDetails(slug){
 const serial=++detailVersion;const x=await api('/api/marketplace/'+encodeURIComponent(slug));if(serial!==detailVersion)return;const l=x.listing;const u=new URL(location.href);u.searchParams.set('server',l.slug);history.replaceState(null,'',u.pathname+u.search+u.hash);
 const detail=$('#market-details');detail.classList.remove('hidden');
 detail.innerHTML='<span class="workspace-eyebrow">'+esc(l.category.replaceAll('-',' '))+'</span><h3>'+esc(l.name)+'</h3><p>'+esc(l.readme)+'</p><p class="fd-market-tools">Tools: '+x.tools.map(t=>esc(t.name)).join(' · ')+'</p><code>'+esc(location.origin+'/mcp/'+l.slug)+'</code><div><a class="btn btn-primary btn-small" href="/connect?server='+encodeURIComponent(l.slug)+'">Get connection settings ↗</a> <a class="btn btn-outline btn-small" href="/passport?server='+encodeURIComponent(l.slug)+'">Evidence Passport ↗</a> <a class="btn btn-outline btn-small" href="/doctor?server='+encodeURIComponent(l.slug)+'">MCP Doctor ↗</a></div>';
 const actions=document.createElement('div');actions.className='fd-market-detail-actions';const share=document.createElement('a');share.href='/marketplace?server='+encodeURIComponent(l.slug);share.textContent='Permalink ↗';const close=document.createElement('button');close.className='btn btn-outline btn-small';close.type='button';close.textContent='Close details';close.onclick=()=>{detailVersion++;detail.classList.add('hidden');const u=new URL(location.href);u.searchParams.delete('server');history.replaceState(null,'',u.pathname+u.search+u.hash);Array.from(document.querySelectorAll('[data-listing]')).find(b=>b.dataset.listing===l.slug)?.focus()};actions.append(share,close);detail.append(actions);detail.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-listing]');if(b)showDetails(b.dataset.listing).catch(x=>$('#market-count').textContent=x.message);});
$('#market-query').addEventListener('input',()=>{syncFilters();clearTimeout(timer);timer=setTimeout(()=>refresh().catch(directoryError),220)});
$('#market-category').addEventListener('change',()=>{syncFilters();refresh().catch(directoryError)});
for(const id of ['market-sort','market-review'])$('#'+id).addEventListener('change',()=>{syncFilters();renderListings()});
$('#market-clear').addEventListener('click',()=>{$('#market-query').value='';$('#market-category').value='';$('#market-sort').value='default';$('#market-review').value='';syncFilters();refresh().catch(x=>{$('#market-list').setAttribute('aria-busy','false');$('#market-count').textContent=x.message});});
$('#market-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const button=form.querySelector('button[type=submit]');button.disabled=true;try{
 const fd=new FormData(form),id=String(fd.get('server'));
 const body={category:fd.get('category'),tagline:fd.get('tagline'),docs_url:fd.get('docs_url'),readme:fd.get('readme')};
 const r=await api('/api/servers/'+encodeURIComponent(id)+'/listing',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 $('#market-publish-status').textContent='Your published server is now listed. Publisher identity is not independently verified.';await refresh();await showDetails(r.slug);
 }catch(x){$('#market-publish-status').textContent='Listing not saved: '+x.message;}finally{button.disabled=false;}});
let curatedKind=['connection','starter','external'].includes(initial.get('kind'))?initial.get('kind'):'all';
$('#market-query').value=(initial.get('q')||'').slice(0,200);$('#curated-query').value=(initial.get('catalog')||'').slice(0,200);
if(['reviewed','name','tools'].includes(initial.get('sort')))$('#market-sort').value=initial.get('sort');
if(['reviewed','submitted'].includes(initial.get('review')))$('#market-review').value=initial.get('review');
function topicOf(card){return (card.querySelector('.integration-type')?.textContent||'Other').trim().toLowerCase()}
function updateTopics(preferred){const select=$('#curated-category'),old=preferred??select.value,topics=[...new Set([...document.querySelectorAll('[data-curated-kind].integration-card')].map(topicOf))].sort();select.replaceChildren(new Option('All topics',''),...topics.map(t=>new Option(t.charAt(0).toUpperCase()+t.slice(1),t)));select.value=topics.includes(old)?old:''}
function setKind(kind){curatedKind=kind;document.querySelectorAll('[data-fr-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.frKind===kind)));document.querySelectorAll('[data-curated-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.curatedFilter===kind)))}
setKind(curatedKind);updateTopics(initial.get('topic'));
function filterCurated(){
 const query=$('#curated-query').value.trim().toLowerCase();let total=0;
 document.querySelectorAll('.fd-curated-grid .integration-card[data-curated-kind]').forEach(card=>{const visible=(curatedKind==='all'||card.dataset.curatedKind===curatedKind)&&card.textContent.toLowerCase().includes(query)&&(!$('#curated-category').value||topicOf(card)===$('#curated-category').value);card.hidden=!visible;if(visible)total++});
 $('#curated-count').textContent=total?total+' matching catalog item'+(total===1?'':'s'):'No matching catalog items. Try another search or filter.';
}
for(const [id,event] of [['curated-query','input'],['curated-category','change']])$('#'+id).addEventListener(event,()=>{filterCurated();syncFilters()});$('#curated-reset').onclick=()=>{$('#curated-query').value='';$('#curated-category').value='';setKind('all');filterCurated();syncFilters()};
document.querySelectorAll('[data-curated-filter]').forEach(button=>button.addEventListener('click',()=>{setKind(button.dataset.curatedFilter);filterCurated();syncFilters()}));
async function loadCurated(target){
 if(!target)return;
 const marks={hacker_news:'ycombinator',github_repository:'github',github_profile:'github',npm_package:'npm',pypi_package:'pypi'};
 try{const data=await api('/api/templates');target.innerHTML=data.templates.map(t=>'<article class="integration-card" data-curated-kind="starter"><div class="integration-card-top">'+(marks[t.id]?'<span class="pq-logo"><img src="/brand-icons/'+marks[t.id]+'.svg" width="30" height="30" alt="" loading="lazy"></span>':'<span class="pq-server-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16"/></svg></span>')+'<span class="integration-state starter">API starter</span></div><span class="integration-type">'+esc(t.category)+'</span><h3>'+esc(t.name)+'</h3><p>'+esc(t.description)+'</p><a href="/?starter='+encodeURIComponent(t.id)+'#studio">Build from starter ↗</a></article>').join('');}
 catch{target.innerHTML='<p role="status">Starter catalog is temporarily unavailable. <a href="/#studio">Open Studio</a> to try again.</p>';}
}
async function loadProviderCatalog(target){
 if(!target)return;
 try{
  const result=await api('/api/provider-templates');
  for(const p of result.providers){
   const card=document.createElement('article');card.className='integration-card';card.dataset.curatedKind=p.auth==='none'?'starter':'connection';
   const top=document.createElement('div');top.className='integration-card-top';
   const state=document.createElement('span');state.className='integration-state starter';state.textContent=p.auth==='none'?'Public API starter':'Connection starter';top.append(state);
   const category=document.createElement('span');category.className='integration-type';category.textContent=p.category;
   const heading=document.createElement('h3');heading.textContent=p.name;
   const text=document.createElement('p');text.textContent=(p.write_count?p.read_count+' reads · '+p.write_count+' authorized action(s). ':p.tool_count+' read-only tools. ') + p.credential + (p.optional_resource_actions?' Select a resource during setup to enable authorized actions.':'');
   const connect=document.createElement('a');connect.href='/?provider='+encodeURIComponent(p.id)+'#studio';connect.textContent='Create integration ↗';
   const docs=document.createElement('a');docs.href=p.docs;docs.target='_blank';docs.rel='noopener noreferrer';docs.textContent='Official API docs ↗';
   card.append(top,category,heading,text,connect,docs);target.append(card);
  }
 }catch{const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Provider connection starters are temporarily unavailable.';target.append(note)}
}
async function loadCatalogSections(){
 const root=$('#curated-starters');if(!root)return;
 root.setAttribute('aria-busy','true');
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Loading API and connection starters…';root.replaceChildren(status);
 const starters=document.createDocumentFragment(),providers=document.createDocumentFragment();
 // Independent requests: slow or unavailable public API starters must not prevent provider discovery.
 await Promise.allSettled([
  (async()=>{const temp=document.createElement('div');await loadCurated(temp);starters.append(...temp.childNodes);root.append(starters);filterCurated()})(),
  (async()=>{if(!$('#provider-catalog-server')){await loadProviderCatalog(providers);root.append(providers);filterCurated()}})()
 ]);
 status.remove();root.setAttribute('aria-busy','false');
 updateTopics(new URLSearchParams(location.search).get('topic'));filterCurated();
}
filterCurated();loadCatalogSections();load();

// Directory layout and review controls operate on the existing real listing collection.
for(const b of document.querySelectorAll('[data-fr-view]'))b.addEventListener('click',()=>{const mode=b.dataset.frView;$('#market-list').classList.toggle('fr-list-view',mode==='list');document.querySelectorAll('[data-fr-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
for(const b of document.querySelectorAll('[data-fr-review]'))b.addEventListener('click',()=>{$('#market-review').value=b.dataset.frReview;syncFilters();renderListings()});

for(const b of document.querySelectorAll('[data-fr-kind]'))b.addEventListener('click',()=>{setKind(b.dataset.frKind);$('#curated-query').value='';$('#curated-category').value='';filterCurated();syncFilters()});
for(const b of document.querySelectorAll('[data-fr-collection]'))b.addEventListener('click',()=>{setKind('all');$('#curated-query').value=b.dataset.frCollection;$('#curated-category').value='';filterCurated();syncFilters();$('#curated-title').scrollIntoView({block:'start'});$('#curated-query').focus({preventScroll:true})});

for(const b of document.querySelectorAll('[data-fr-catalog-view]'))b.addEventListener('click',()=>{const grid=document.querySelector('.fd-curated-grid');grid.classList.toggle('fr-catalog-list',b.dataset.frCatalogView==='list');document.querySelectorAll('[data-fr-catalog-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
