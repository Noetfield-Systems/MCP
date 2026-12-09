import {openRemote} from '../src/external-mcp.mjs';
import {inspectMcp,inspectionRemedies} from '../src/mcp-inspection.mjs';
import {writeFile} from 'node:fs/promises';
const originalSources=[
 {name:'OpenAI Docs',endpoint:'https://developers.openai.com/mcp',documentation:'https://developers.openai.com/learn/docs-mcp'},
 {name:'Microsoft Learn',endpoint:'https://learn.microsoft.com/api/mcp',documentation:'https://learn.microsoft.com/en-us/training/support/mcp'},
 {name:'Astro Docs',endpoint:'https://mcp.docs.astro.build/mcp',documentation:'https://docs.astro.build/en/guides/build-with-ai/'},
 {name:'Cloudflare Docs',endpoint:'https://docs.mcp.cloudflare.com/mcp',documentation:'https://developers.cloudflare.com/changelog/post/2026-10-22-cloudflare-mcp-servers-retire-sse/'}
];
// Second cohort is a continuation, not a replacement of the original four observations.
const continuationSources=[
 {name:'Context7',endpoint:'https://mcp.context7.com/mcp',documentation:'https://github.com/upstash/context7/blob/master/server.json'},
 {name:'DeepWiki',endpoint:'https://mcp.deepwiki.com/mcp',documentation:'https://github.com/CognitionAI/deepwiki'},
 {name:'Hugging Face',endpoint:'https://huggingface.co/mcp',documentation:'https://huggingface.co/docs/hub/agents-mcp'},
 {name:'Stripe',endpoint:'https://mcp.stripe.com/',documentation:'https://github.com/mcp/com.stripe/mcp'},
 {name:'Notion',endpoint:'https://mcp.notion.com/mcp',documentation:'https://www.notion.com/help/notion-mcp'},
 {name:'Sentry',endpoint:'https://mcp.sentry.dev/mcp',documentation:'https://mcp.sentry.dev/'},
 {name:'Linear',endpoint:'https://mcp.linear.app/mcp',documentation:'https://linear.app/docs/mcp'},
 {name:'Atlassian',endpoint:'https://mcp.atlassian.com/v2/mcp',documentation:'https://support.atlassian.com/atlassian-ai-gateway/docs/get-started-with-the-atlassian-remote-mcp-server/'},
 {name:'GitHub',endpoint:'https://api.githubcopilot.com/mcp/',documentation:'https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/set-up-the-github-mcp-server'},
 {name:'Supabase',endpoint:'https://mcp.supabase.com/mcp',documentation:'https://supabase.com/docs/guides/ai-tools/mcp'},
 {name:'DigitalOcean',endpoint:'https://mcp.digitalocean.com/mcp',documentation:'https://docs.digitalocean.com/reference/mcp/configure-mcp/'},
 {name:'Google Kubernetes Engine',endpoint:'https://container.googleapis.com/mcp',documentation:'https://docs.cloud.google.com/kubernetes-engine/docs/reference/mcp'}
];
const batch=process.env.FOUNDRY_INSPECTION_BATCH||'original';
if(!['original','continuation','diagnostic-retest'].includes(batch))throw Error('UNKNOWN_RESEARCH_BATCH');
const failed=new Set(['Stripe','Notion','Sentry','Linear','Atlassian','GitHub','Supabase','DigitalOcean']);
const sources=batch==='diagnostic-retest'?continuationSources.filter(s=>failed.has(s.name)):batch==='continuation'?continuationSources:originalSources;
const rows=[],tokenInputs=[];
for(const source of sources){
 const r=await inspectMcp(source.endpoint,{open:async(...args)=>{const remote=await openRemote(...args);tokenInputs.push({endpoint:source.endpoint,definitions:JSON.stringify(remote.catalog.map(t=>({name:t.name,description:t.description||'',inputSchema:t.inputSchema})))});return remote}});
 const row={...source,...r,recommendations:inspectionRemedies(r)};
 rows.push(row);console.log(JSON.stringify(row));
 await new Promise(resolve=>setTimeout(resolve,1500));
}
await writeFile('/tmp/foundry-inspection-token-inputs.json',JSON.stringify(tokenInputs));
await writeFile('/tmp/foundry-inspection-results.json',JSON.stringify({classification:'public_metadata_pilot_not_customer_evidence',batch,cohort_size:sources.length,commit:process.env.GITHUB_SHA||null,rows},null,2));
