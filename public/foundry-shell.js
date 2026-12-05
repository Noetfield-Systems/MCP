/* Shared Foundry navigation and theme preferences. No external scripts or private data. */
(()=>{
 'use strict';
 const root=document.documentElement,KEY='foundry-theme-v4',legacy='foundry-workspace-theme';
 const media=matchMedia('(prefers-color-scheme: light)');
 const get=()=>{try{const t=localStorage.getItem(KEY)||localStorage.getItem(legacy);return ['light','dark','system'].includes(t)?t:'system'}catch{return 'system'}};
 const system=()=>media.matches?'light':'dark';
 const STYLE='foundry-design-profile-v1',profiles={atelier:{mode:'light',canvas:'#eae6de'},carbon:{mode:'dark',canvas:'#111824'},verdigris:{mode:'light',canvas:'#e1e8e1'},nocturne:{mode:'dark',canvas:'#24212e'}};
 const standard=mode=>mode==='light'?'atelier':'carbon';
 const preferred=mode=>{try{const id=localStorage.getItem(STYLE);if(Object.hasOwn(profiles,id)&&profiles[id].mode===mode)return id}catch{}return standard(mode)};
 let preference=get();
 function apply(theme,save=false,profile){
  preference=['light','dark','system'].includes(theme)?theme:'system';
  const t=preference==='system'?system():preference,id=preference==='system'?standard(t):Object.hasOwn(profiles,profile)&&profiles[profile].mode===t?profile:preferred(t);
  root.dataset.foundryPreference=preference;root.dataset.foundryTheme=t;root.dataset.foundryStyle=id;root.style.colorScheme=t;
  if(document.body?.classList.contains('gw'))document.body.dataset.theme=t;
  const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=profiles[id].canvas;
  if(save)try{localStorage.setItem(KEY,preference);localStorage.setItem(legacy,preference);if(preference==='system')localStorage.removeItem(STYLE);else localStorage.setItem(STYLE,id)}catch{}
  document.querySelectorAll('[data-fd-theme],#theme-toggle').forEach(b=>{b.setAttribute('aria-label','Appearance: '+preference.charAt(0).toUpperCase()+preference.slice(1));b.title=b.getAttribute('aria-label');b.innerHTML=preference==='system'?monitor:t==='light'?sun:moon});
  document.querySelectorAll('[data-appearance-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.appearanceChoice===preference)));
  window.dispatchEvent(new CustomEvent('foundry:theme',{detail:{mode:t,id,preference}}));
 }
 function choose(mode){if(!['light','dark','system'].includes(mode))return false;apply(mode,true,mode==='system'?undefined:standard(mode));return true}
 window.FoundryDesign=Object.freeze({select(id){if(!Object.hasOwn(profiles,id))return false;apply(profiles[id].mode,true,id);return true},setAppearance:choose,current(){return {mode:root.dataset.foundryTheme,id:root.dataset.foundryStyle,preference}}});
 const sun='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';
 const moon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/></svg>';
 const searchIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>';
 const monitor='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4M8 21h8"/></svg>';
 apply(preference);
 media.addEventListener('change',()=>{if(preference==='system')apply('system')});
 const routes=[
 ['Product discovery','/explore','Explore Foundry for individuals, businesses, teams and developers'],['Platform','/','Build, test and publish MCP servers'],['Workspace','/workspace','Manage account, connections, servers and credentials'],['AI Chat','/chat','Chat with a selected AI provider and save conversations'],['Projects','/workspace-assets#projects','Manage personal projects and knowledge'],['AI Agents','/workspace-assets#agents','Create reusable AI assistants'],['Workflow Studio','/workflows','Build and run native MCP workflows'],['Studio','/#studio','Create and manage your MCP servers'],['Marketplace','/marketplace','Browse public integration listings'],['Google Workspace','/google-workspace','Connect Google services and AI clients'],['Judge.me','/judgeme.html','Connect merchant reviews'],['Connect AI client','/connect','Installation and connection settings'],['Developer documentation','/developers','API and MCP technical reference'],['Commerce engineering','/commerce','Shopify authentication and Gadget migration'],['Solutions','/solutions','API integration solutions'],['Providers','/providers','Provider integrations'],['Readiness','/readiness','Agent readiness assessment'],['Blueprints','/blueprints','MCP implementation blueprints'],['Web3','/web3','Blockchain tools and services'],['Agency','/agency','Agency engineering'],['Channel','/channel','Partnership distribution'],['Launch','/launch','Launch intelligence'],['Evidence Passport','/passport','Server evidence and capability record'],['MCP Doctor','/doctor','Connection diagnostics'],['Verification Lab','/lab','Verification tools'],['Teams','/team','Team access'],['OAuth','/oauth','Authorization settings'],['Account','/account.html','Sign-in and account access'],['Work with us','/collaborate','Technical partnerships'],['Privacy','/privacy','Privacy and data practices']];
 function ready(){
  if(document.querySelector('.foundry-nav')){document.body.classList.add('pq-public');if(!document.querySelector('link[href^="/product-quality.css"]')){const style=document.createElement('link');style.rel='stylesheet';style.href='/product-quality.css?v=1';document.head.append(style)}}
  if(!document.querySelector('link[href^="/frontier-reference.css"]')){const style=document.createElement('link');style.rel='stylesheet';style.href='/frontier-reference.css?v=5';document.head.append(style)}
  const body=document.body,workspace=body.classList.contains('gw');
  if((body.classList.contains('foundry-app')&&!body.classList.contains('pq-public')||body.classList.contains('gw')||body.classList.contains('jm-page'))&&!document.querySelector('link[href^="/frontier-workspace-system.css"]')){const style=document.createElement('link');style.rel='stylesheet';style.href='/frontier-workspace-system.css?v=1';document.head.append(style)}
  const dialog=document.createElement('dialog');dialog.className='fd-dialog';dialog.setAttribute('aria-labelledby','fd-dialog-title');dialog.innerHTML='<div class="fd-dialog-head"><h2 id="fd-dialog-title">Find anything in Foundry</h2><button type="button" class="fd-icon-button" data-fd-close aria-label="Close search">×</button></div><input class="fd-query" type="search" aria-label="Search pages" placeholder="Search pages and integrations…" autocomplete="off"><div class="fd-result-list" aria-label="Matching destinations"></div><div class="fd-dialog-foot"><span>↑ ↓ Navigate · Enter Open · Esc Close</span><span>⌘ / Ctrl + K</span></div>';body.append(dialog);
  const q=dialog.querySelector('input'),list=dialog.querySelector('.fd-result-list');let previous,serial=0,timer;
  function add(items){for(const [name,url,desc] of items){const a=document.createElement('a'),title=document.createElement('strong'),hint=document.createElement('small'),arrow=document.createElement('span');a.href=url;title.textContent=name;hint.textContent=desc;arrow.textContent='↗';a.append(title,hint,arrow);list.append(a)}}
  function render(){const value=q.value.trim().toLowerCase(),id=++serial;clearTimeout(timer);list.replaceChildren();const matches=routes.filter(x=>x.join(' ').toLowerCase().includes(value));add(matches);if(!matches.length){const p=document.createElement('p');p.textContent='No matching page.';list.append(p)}if(value.length>=2){timer=setTimeout(async()=>{try{const res=await fetch('/api/marketplace?'+new URLSearchParams({q:value}),{credentials:'same-origin',cache:'no-store'});if(!res.ok)return;const data=await res.json();if(id!==serial||!dialog.open)return;const entries=(data.listings||[]).slice(0,6).filter(x=>typeof x.slug==='string'&&typeof x.name==='string').map(x=>[x.name,'/marketplace?server='+encodeURIComponent(x.slug),'Public marketplace listing']);add(entries)}catch{}},180)}}
  function open(){if(dialog.open)return;previous=document.activeElement;q.value='';render();dialog.showModal();q.focus()}
  dialog.addEventListener('close',()=>{serial++;clearTimeout(timer);previous?.focus?.()});dialog.querySelector('[data-fd-close]').onclick=()=>dialog.close();q.addEventListener('input',render);
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();return}const links=[...list.querySelectorAll('a')],i=links.indexOf(document.activeElement);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(links.length)links[i<0?(e.key==='ArrowDown'?0:links.length-1):(i+(e.key==='ArrowDown'?1:links.length-1))%links.length].focus()}else if(e.key==='Enter'&&document.activeElement===q&&links[0]){e.preventDefault();links[0].click()}});
  document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open()}});
  const appearance=document.createElement('div');appearance.id='fd-appearance';appearance.className='fd-appearance';appearance.hidden=true;appearance.setAttribute('role','group');appearance.setAttribute('aria-label','Appearance');
  const heading=document.createElement('div');heading.className='fd-appearance-label';heading.textContent='Appearance';appearance.append(heading);
  let anchor=null;
  function closeAppearance(restore=false){if(!anchor)return;const last=anchor;anchor.setAttribute('aria-expanded','false');anchor=null;appearance.hidden=true;if(restore)last.focus()}
  for(const [id,label,graphic] of [['light','Light',sun],['dark','Dark',moon],['system','System',monitor]]){const btn=document.createElement('button');btn.type='button';btn.dataset.appearanceChoice=id;btn.setAttribute('aria-pressed',String(id===preference));btn.innerHTML=graphic+'<span>'+label+'</span><span class="fd-appearance-check" aria-hidden="true">✓</span>';btn.onclick=()=>{choose(id);closeAppearance(true)};appearance.append(btn)}
  const note=document.createElement('p');note.textContent='System follows your device settings.';appearance.append(note);body.append(appearance);
  function openAppearance(btn){if(anchor===btn){closeAppearance(true);return}closeAppearance();anchor=btn;btn.setAttribute('aria-expanded','true');appearance.hidden=false;const rect=btn.getBoundingClientRect(),w=appearance.offsetWidth,h=appearance.offsetHeight;appearance.style.left=Math.max(8,Math.min(innerWidth-w-8,rect.right-w))+'px';appearance.style.top=Math.max(8,rect.bottom+h+8<=innerHeight?rect.bottom+8:rect.top-h-8)+'px';appearance.querySelector('[aria-pressed=true]')?.focus()}
  function bindAppearance(btn){btn.removeAttribute('aria-pressed');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','fd-appearance');btn.onclick=()=>openAppearance(btn)}
  document.addEventListener('pointerdown',e=>{if(anchor&&!appearance.contains(e.target)&&!anchor.contains(e.target))closeAppearance()});
  document.addEventListener('keydown',e=>{if(anchor&&e.key==='Escape'){e.preventDefault();closeAppearance(true)}});
  appearance.addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();const buttons=[...appearance.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);buttons[(i+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus()});
  addEventListener('resize',()=>closeAppearance());addEventListener('scroll',()=>closeAppearance(),{passive:true});
  function controls(includeTheme){const wrap=document.createElement('div');wrap.className='fd-controls';const search=document.createElement('button');search.type='button';search.className='fd-icon-button';search.setAttribute('aria-label','Find pages and integrations');search.title='Search (Ctrl/⌘ K)';search.innerHTML=searchIcon;search.onclick=open;wrap.append(search);if(includeTheme){const theme=document.createElement('button');theme.type='button';theme.className='fd-icon-button';theme.dataset.fdTheme='';bindAppearance(theme);wrap.append(theme)}return wrap}
  const target=workspace?document.querySelector('.gw-top-actions'):document.querySelector('.foundry-nav .nav-actions,.jm-header,.fw-top-actions,.ds-top-actions,.chat-top-actions,.asset-top-actions,.wf-top-actions,.signin-top-actions');
  const bar=controls(!workspace);if(target)target.prepend(bar);else{bar.classList.add('fd-controls-floating');body.append(bar)}
  const nav=document.querySelector('.foundry-nav #primary-nav');if(nav){const mobile=controls(true);mobile.classList.add('fd-mobile-tools');mobile.style.display='none';nav.append(mobile)}
  if(workspace){const toggle=document.getElementById('theme-toggle');if(toggle)bindAppearance(toggle)}
  apply(preference);
  addEventListener('storage',e=>{if(e.key===KEY||e.key===STYLE||e.key===null)apply(get())});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
