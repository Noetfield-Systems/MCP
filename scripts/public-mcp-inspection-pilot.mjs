import {openRemote} from '../src/external-mcp.mjs';
import {inspectMcp,inspectionRemedies} from '../src/mcp-inspection.mjs';
import {writeFile} from 'node:fs/promises';
const sources=[
 {name:'OpenAI Docs',endpoint:'https://developers.openai.com/mcp',documentation:'https://developers.openai.com/learn/docs-mcp'},
 {name:'Microsoft Learn',endpoint:'https://learn.microsoft.com/api/mcp',documentation:'https://learn.microsoft.com/en-us/training/support/mcp'},
 {name:'Astro Docs',endpoint:'https://mcp.docs.astro.build/mcp',documentation:'https://docs.astro.build/en/guides/build-with-ai/'},
 {name:'Cloudflare Docs',endpoint:'https://docs.mcp.cloudflare.com/mcp',documentation:'https://developers.cloudflare.com/changelog/post/2026-10-22-cloudflare-mcp-servers-retire-sse/'}
];
const rows=[],tokenInputs=[];
for(const source of sources){
 const r=await inspectMcp(source.endpoint,{open:async(...args)=>{const remote=await openRemote(...args);tokenInputs.push({endpoint:source.endpoint,definitions:JSON.stringify(remote.catalog.map(t=>({name:t.name,description:t.description||'',inputSchema:t.inputSchema})))});return remote}});
 const row={...source,...r,recommendations:inspectionRemedies(r)};
 rows.push(row);console.log(JSON.stringify(row));
 await new Promise(resolve=>setTimeout(resolve,1500));
}
await writeFile('/tmp/foundry-inspection-token-inputs.json',JSON.stringify(tokenInputs));
await writeFile('/tmp/foundry-inspection-results.json',JSON.stringify({classification:'public_metadata_pilot_not_customer_evidence',cohort_size:sources.length,commit:process.env.GITHUB_SHA||null,rows},null,2));
