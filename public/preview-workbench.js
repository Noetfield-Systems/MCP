// Local illustrative API starter explorer; the selected link opens the real existing Studio.
(()=>{
 const tabs=[...document.querySelectorAll('.hero-art [data-wb-tab]')],sources=[...document.querySelectorAll('[data-wb-source]')];
 const label=document.getElementById('wb-code-label'),kind=document.getElementById('wb-code-kind'),code=document.getElementById('wb-code-content'),title=document.getElementById('wb-source-title'),open=document.getElementById('wb-open-starter');
 if(!tabs.length||!label||!kind||!code)return;
 const examples={
 world_bank_countries:{title:'World Bank Country Data',tool:'country_facts',url:'api.worldbank.org/v2/country/CA?format=json',output:'country / capital / region',result:{country:'Canada',capital:'Ottawa',region:'North America'}},
 github_repository:{title:'GitHub Repository',tool:'read_repository',url:'api.github.com/repos/Noetfield-Systems/MCP',output:'name / description / default_branch',result:{name:'MCP',description:'Example repository metadata',default_branch:'main'}},
 npm_package:{title:'npm Package Intelligence',tool:'latest_package_metadata',url:'registry.npmjs.org/express/latest',output:'name / version / license / dependencies',result:{name:'express',version:'<version>',license:'<license>'}}
 };
 let source='world_bank_countries',tab='definition';
 function render(){
 const x=examples[source];const args=source==='github_repository'?{owner:'Noetfield-Systems',repo:'MCP'}:source==='npm_package'?{package:'express'}:{country:'CA'};const graph=document.getElementById('fr-graph-tool'),sample=document.getElementById('fr-example-args'),select=document.getElementById('fr-test-source'),run=document.getElementById('fr-open-test');if(graph)graph.textContent=x.tool;if(sample)sample.textContent=JSON.stringify(args,null,2);if(select)select.value=source;if(run)run.href='/?studio=1&starter='+encodeURIComponent(source)+'#studio';if(title)title.textContent='API / '+x.title;if(open)open.href='/?starter='+encodeURIComponent(source)+'#studio';
 const view=tab==='definition'?{label:'TOOL / '+x.tool,kind:'HTTP GET',body:JSON.stringify({name:x.tool,method:'GET',url:'https://'+x.url,exampleArguments:args,output:x.output},null,2)}:tab==='result'?{label:'EXAMPLE / RESPONSE SHAPE',kind:'ILLUSTRATIVE JSON',body:JSON.stringify(x.result,null,2)+'\n\n// Example shape, not a live API response'}:{label:'REMOTE / MCP ENDPOINT',kind:'STREAMABLE HTTP',body:'POST /mcp/your-server\nAccept: application/json, text/event-stream\nMethod: tools/list\n\n// Publish from the real Studio'};
 label.textContent=view.label;kind.textContent=view.kind;code.replaceChildren();for(const line of view.body.split('\n')){const row=document.createElement('div');row.className='fr-code-line';const pieces=line.split(/("(?:[^"\\]|\\.)*"|\b(?:true|false|null)\b)/g);for(const [i,part] of pieces.entries()){const token=document.createElement('span');token.textContent=part;token.className=i%2?'fr-code-string':'';row.append(token)}code.append(row)}
 for(const b of document.querySelectorAll('[data-fr-preview-tab]'))b.setAttribute('aria-pressed',String(b.dataset.frPreviewTab===tab));
 for(const t of tabs){const active=t.dataset.wbTab===tab;t.classList.toggle('selected',active);t.setAttribute('aria-selected',String(active))}
 for(const b of sources)b.setAttribute('aria-pressed',String(b.dataset.wbSource===source));
 }
 document.getElementById('fr-test-source')?.addEventListener('change',e=>{if(Object.hasOwn(examples,e.target.value)){source=e.target.value;tab='definition';render()}});
 render();
 for(const b of sources)b.addEventListener('click',()=>{if(!Object.hasOwn(examples,b.dataset.wbSource))return;source=b.dataset.wbSource;tab='definition';render()});
 for(const b of document.querySelectorAll('[data-fr-preview-tab]'))b.addEventListener('click',()=>{tab=b.dataset.frPreviewTab;render()});
 for(const b of tabs)b.addEventListener('click',()=>{if(!['definition','result','endpoint'].includes(b.dataset.wbTab))return;tab=b.dataset.wbTab;render()});
})();
