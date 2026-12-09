import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const manifest=JSON.parse(readFileSync(process.argv[2]||new URL('../server.json',import.meta.url),'utf8'));
const remote=manifest.remotes[0].url;
assert.equal(remote,'https://mcp.noetfield.com/mcp/foundry');
const client=new Client({name:'beacon-public-registry-verifier',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
const transport=new StreamableHTTPClientTransport(new URL(remote));
try {
 await client.connect(transport);
 const result=await client.listTools();
 assert.ok(result.tools.some(t=>t.name==='search_servers'));
 const response=await client.callTool({name:'search_servers',arguments:{query:'beacon-verification-nonexistent-sample'}});
 assert.equal(Boolean(response.isError),false);
 assert.ok(Array.isArray(response.content));
 console.log(JSON.stringify({remote,initialize:'passed',tools_list:'passed',tool_count:result.tools.length,read_only_call:'passed',observed_at:new Date().toISOString()}));
} finally {await client.close();}
