// Portable, read-only starter definitions. Opening a template does not execute it.
const ref=$ref=>({$ref});
const input=(value)=>({id:'input',type:'input',label:'Task input',value});
const search=(id,label,query,dependsOn)=>({id,type:'mcp_read',label,source:'public',tool:'search_servers',args:{query},...(dependsOn?{dependsOn}:{})});
const output=value=>({id:'output',type:'output',label:'Result',value});
const definitions=[
 {id:'directory-search',name:'Find MCP integrations',description:'Search the real public MCP directory for a selected topic.',nodes:[input({query:'commerce'}),search('read','Search directory',ref('input.query')),output(ref('read.data'))]},
 {id:'compare-integrations',name:'Compare two integration searches',description:'Run two independent directory searches in parallel and combine their returned data.',nodes:[input({first:'developer',second:'commerce'}),search('first','Search first topic',ref('input.first'),['input']),search('second','Search second topic',ref('input.second'),['input']),output({first:ref('first.data'),second:ref('second.data')})]},
 {id:'conditional-search',name:'Conditional directory search',description:'Choose a query with a conditional node, then search and return the actual directory result.',nodes:[input({usePrimary:true,primary:'commerce',alternate:'weather'}),{id:'choose',type:'condition',label:'Choose search topic',value:{condition:ref('input.usePrimary'),whenTrue:ref('input.primary'),whenFalse:ref('input.alternate')}},search('read','Search selected topic',ref('choose')),output({query:ref('choose'),results:ref('read.data')})]}
];
export const workflowTemplates=()=>definitions.map(({id,name,description})=>({id,name,description}));
export function workflowTemplate(id){const t=definitions.find(x=>x.id===id);if(!t)return null;return structuredClone({name:t.name,nodes:t.nodes});}
