/* Shared application navigation; preserve existing account-scoped controllers. */
(()=>{
 const route=location.pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
 const paths=[
 ['chat','AI Chat','/chat','M4 5h16v12H9l-5 4z'],
 ['projects','Projects','/workspace-assets#projects','M3 7h7l2 2h9v11H3z'],
 ['knowledge','Knowledge','/workspace-assets#knowledge','M5 3h12l3 3v15H5z M8 10h9M8 14h9'],
 ['agents','Agents','/workspace-assets#agents','M5 7h14v12H5z M12 3v4M9 12h.01M15 12h.01M9 16h6'],
 ['workflows','Workflows','/workflows','M6 5h5v5H6z M13 14h5v5h-5z M11 7h5v7M8 10v6h5'],
 ['connections','Connections','/workspace#connections','M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-12 0zm6 9v4'],
 ['studio','MCP Studio','/?studio=1#studio','m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16'],
 ['marketplace','Marketplace','/marketplace','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
 ['deployments','Deployments','/workspace#servers','M12 3 3 8l9 5 9-5z M3 12l9 5 9-5M3 16l9 5 9-5'],
 ['billing','Usage & Billing','/workspace#billing','M3 5h18v14H3z M3 10h18M7 15h4']
 ];
 const svg=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
 const node=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const active=()=>route==='/chat'?'chat':route==='/workspace-assets'?(location.hash==='#agents'?'agents':location.hash==='#knowledge'?'knowledge':'projects'):route==='/workflows'?'workflows':route==='/marketplace'?'marketplace':route==='/workspace'?(location.hash==='#billing'?'billing':location.hash==='#servers'?'deployments':location.hash==='#connections'?'connections':''):'';
 function build(rail){
 const brand=node('a','app-brand');brand.href='/chat';const mark=node('span','app-brand-mark');mark.setAttribute('aria-hidden','true');mark.innerHTML='<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><g transform="rotate(-12 16 16)"><rect x="5" y="5" width="10" height="10" rx="2.5" fill="currentColor"/><rect x="17" y="5" width="10" height="10" rx="2.5" fill="#a8c4ff"/><rect x="5" y="17" width="10" height="10" rx="2.5" fill="#8ce8c7"/><rect x="17" y="17" width="10" height="10" rx="2.5" fill="currentColor"/></g></svg>';brand.append(mark,node('span','','MCP Foundry'));
 const sw=node('details','app-switch'),summary=node('summary','','Personal workspace'),menu=node('div','app-switch-menu');for(const [label,href] of [['Personal workspace','/chat'],['Organizations & shared library','/team#organizations'],['Workspace overview','/workspace']]){const a=node('a','',label);a.href=href;menu.append(a)}sw.append(summary,menu);
 const newButton=rail.querySelector('#new')||node('a','app-new');if(newButton.tagName==='A')newButton.href='/chat';newButton.className='app-new';newButton.replaceChildren(node('span','','＋ New'));
 const search=node('button');search.type='button';search.innerHTML=svg('M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13m5 11 5 5');search.append(node('span','','Search'));search.onclick=()=>document.querySelector('.fd-controls button[aria-label="Find pages and integrations"]')?.click();
 const nav=node('nav','app-nav');nav.setAttribute('aria-label','Main application navigation');const searchHint=node('kbd','fr-nav-shortcut','⌘ K');search.append(searchHint);nav.append(search);const group=node('div','fr-nav-group','WORKSPACE');group.setAttribute('aria-hidden','true');nav.append(group);
 for(const [id,label,href,icon] of paths){if(id==='connections'){const group=node('div','fr-nav-group','BUILD & OPERATE');group.setAttribute('aria-hidden','true');nav.append(group)}const a=node('a');a.href=href;a.dataset.appRoute=id;a.innerHTML=svg(icon);a.append(node('span','',label));nav.append(a)}
 const update=()=>{for(const a of nav.querySelectorAll('[data-app-route]')){if(a.dataset.appRoute===active())a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}};update();addEventListener('hashchange',update);
 const searchInput=rail.querySelector('#search'),history=rail.querySelector('#history'),historyWrap=node('details','app-history');historyWrap.append(node('summary','','Conversations'));if(searchInput&&history){searchInput.setAttribute('aria-label','Search conversation titles');historyWrap.append(searchInput,history)}
 const account=node('a','app-bottom');account.href='/account.html';const avatar=node('span','app-avatar');avatar.innerHTML=svg('M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0');account.append(avatar,node('span','','Account & settings'));
 const close=node('button','app-mobile-close','×');close.type='button';close.setAttribute('aria-label','Close navigation');close.onclick=e=>{e.preventDefault();e.stopPropagation();(document.querySelector('#sidebar-toggle')||document.querySelector('.app-mobile-toggle'))?.click()};const brandRow=node('div','app-brand-row');brandRow.style.display='flex';brandRow.style.alignItems='flex-start';brandRow.append(brand,close);rail.replaceChildren(brandRow,sw,newButton,nav,...(history?[historyWrap]:[]),account);
 if(history)new MutationObserver(()=>{if(history.children.length)historyWrap.open=true}).observe(history,{childList:true});
 }
 function mobileRail(rail,toggle,isOpen,watch){const mq=matchMedia('(max-width:780px)'),overlay=node('button','app-rail-backdrop');overlay.type='button';overlay.hidden=true;overlay.tabIndex=-1;overlay.setAttribute('aria-label','Dismiss navigation');rail.before(overlay);let wasOpen=false;function sync(){const open=mq.matches&&isOpen();overlay.hidden=!open;if(open&&!wasOpen){rail.querySelector('.app-mobile-close')?.focus()}else if(!open&&wasOpen&&mq.matches){toggle.focus()}wasOpen=open}overlay.onclick=()=>{if(isOpen())toggle.click()};rail.addEventListener('click',e=>{const link=e.target.closest('a[href]');if(link&&mq.matches&&isOpen()&&new URL(link.href,location.href).pathname===location.pathname)toggle.click()});new MutationObserver(sync).observe(watch,{attributes:true,attributeFilter:['class','aria-expanded']});mq.addEventListener('change',sync);sync()}
 function ready(){const b=document.body;if(!b.classList.contains('foundry-app')||b.classList.contains('fr-public-market'))return;let rail=b.querySelector('#chat-sidebar');if(rail){rail.classList.add('app-rail');build(rail);const toggle=b.querySelector('#sidebar-toggle');if(toggle)mobileRail(rail,toggle,()=>!b.querySelector('.chat-layout').classList.contains('sidebar-collapsed'),b.querySelector('.chat-layout'));return}
 b.classList.add('app-secondary');rail=node('aside','app-rail');rail.id='app-navigation';build(rail);b.prepend(rail);
 const toggle=node('button','app-mobile-toggle');toggle.type='button';toggle.setAttribute('aria-controls','app-navigation');toggle.setAttribute('aria-expanded','false');toggle.textContent='☰  MCP Foundry / Workspace';toggle.onclick=()=>{const open=b.classList.toggle('app-rail-open');toggle.setAttribute('aria-expanded',String(open))};b.prepend(toggle);mobileRail(rail,toggle,()=>b.classList.contains('app-rail-open'),b);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&b.classList.contains('app-rail-open'))toggle.click()});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
