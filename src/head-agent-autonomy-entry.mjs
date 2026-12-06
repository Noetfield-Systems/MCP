import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {runAutonomy} from './head-agent-autonomy.mjs';
const token=process.env.HEAD_AGENT_FOUNDRY_KEY,runId=process.env.HEAD_AGENT_RUN_ID;
if(!token?.startsWith('fdy_')||process.env.HEAD_AGENT_LIVE_REHEARSAL!=='YES'||!/^autonomy-[-A-Za-z0-9_]{3,48}$/.test(runId||''))throw Error('Explicit scoped autonomy commissioning required');
const c=new Client({name:'noetfield-head-autonomy',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
try{
 await c.connect(new StreamableHTTPClientTransport(new URL('https://mcp.noetfield.com/mcp/foundry'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
 const call=async(name,args)=>{const r=await c.callTool({name,arguments:args});if(r.isError)throw Error('MCP_TOOL_REJECTED');return r.structuredContent||JSON.parse(r.content[0].text);};
 const identity=await call('get_authenticated_identity',{}),status=await call('head_agent_connection_status',{});
 if(!identity.scopes?.includes('head-agent:rehearsal')||status.owner!==identity.account_id||status.scope!=='REHEARSAL_MODEL_ONLY')throw Error('SCOPE_MISMATCH');
 const result=await runAutonomy(call,runId);console.log(JSON.stringify(result));if(result.result!=='PASS')process.exitCode=1;
}finally{await c.close().catch(()=>{});}
