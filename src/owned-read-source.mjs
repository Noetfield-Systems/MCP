import {q} from './db.mjs';
import {executeTool,schemaFor} from './managed-execution.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const isOwnedSource=value=>typeof value==='string'&&value.startsWith('owned:')&&UUID.test(value.slice(6));
const usableTools=s=>(s?.published_snapshot?.tools||[]).filter(t=>t.method==='GET');
function checkSignal(signal){if(signal?.aborted)throw Error('CANCELLED')}
export async function listOwnedSources(owner,query=q){
 if(!owner)throw Error('LOGIN_REQUIRED');
 const {rows}=await query("SELECT id,slug,name,published_snapshot FROM servers WHERE owner_id=$1 AND status='published' AND published_snapshot IS NOT NULL ORDER BY updated_at DESC LIMIT 100",[owner]);
 return rows.filter(s=>usableTools(s).length>0).map(s=>({source:'owned:'+s.id,name:s.name,slug:s.slug,tool_count:usableTools(s).length}));
}
function toolSpec(t){
 const properties=Object.fromEntries((t.params||[]).map(p=>[p.name,{type:p.type,maxLength:p.type==='string'?500:undefined}]));
 return {name:t.name,description:t.description,inputSchema:{type:'object',properties,required:(t.params||[]).filter(p=>p.required).map(p=>p.name),additionalProperties:false}};
}
export async function openOwnedSource(owner,source,signal,{query=q,execute=executeTool}={}){
 if(!owner||!isOwnedSource(source))throw Error('INVALID_OWNED_SOURCE');
 checkSignal(signal);
 const id=source.slice(6);
 async function load(){
  const {rows}=await query("SELECT s.*,a.plan AS owner_plan FROM servers s JOIN accounts a ON a.id=s.owner_id WHERE s.id=$1 AND s.owner_id=$2 AND s.status='published' AND s.published_snapshot IS NOT NULL",[id,owner]);
  const server=rows[0];
  if(!server||server.owner_id!==owner||server.status!=='published')throw Error('OWNED_SOURCE_NOT_AVAILABLE');
  return server;
 }
 const initial=await load(),readTools=usableTools(initial),revision=initial.published_revision;
 return {tools:readTools.map(toolSpec),close:async()=>{},run:async(name,args)=>{
  checkSignal(signal);
  const server=await load();
  if(server.published_revision!==revision)throw Error('SOURCE_REVISION_CHANGED');
  const tool=usableTools(server).find(t=>t.name===name&&readTools.some(i=>i.name===name));
  if(!tool)throw Error('TOOL_NOT_ALLOWED');
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!(tool.params||[]).some(p=>p.name===k)))throw Error('INVALID_TOOL_ARGUMENTS');
  const checked=schemaFor(tool.params).safeParse(args);
  if(!checked.success)throw Error('INVALID_TOOL_ARGUMENTS');
  checkSignal(signal);
  const result=await execute(server,tool,checked.data,{id:owner,scopes:['managed:invoke']});
  return {verified:result.isError!==true,result,source:'https://mcp.noetfield.com/mcp/'+server.slug};
 }};
}
