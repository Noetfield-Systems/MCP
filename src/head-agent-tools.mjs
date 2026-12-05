import * as z from 'zod/v4';
import {explicitScope} from './agent-access.mjs';
const ORIGIN='https://noetfield-agent-fabric-staging-staging.up.railway.app';
const ROOT='/api/head-agent/v1';
const rid=z.string().min(12).max(100);
const mid=z.string().regex(/^ha_[a-f0-9]{32}$/);
const sid=z.string().regex(/^hs_[a-f0-9]{32}$/);
export function registerHeadAgentTools(mcp,principal,{env=process.env,fetchImpl=fetch}={}){
  // Explicit grant and exact server-configured owner. Legacy broad keys and
  // normal builder OAuth do not acquire this authority automatically.
  if(!principal||!env.HEAD_AGENT_OWNER_ID||principal.id!==env.HEAD_AGENT_OWNER_ID||
     !explicitScope(principal,'head-agent:rehearsal')||String(env.HEAD_AGENT_BRIDGE_KEY||'').length<32)return [];
  const names=[];
  const invoke=async(path,method='GET',body)=>{
    try{
      const response=await fetchImpl(ORIGIN+ROOT+path,{method,redirect:'error',
        headers:{Authorization:'Bearer '+env.HEAD_AGENT_BRIDGE_KEY,'X-Head-Owner':principal.id,'Content-Type':'application/json'},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
      if(!response.ok)return {isError:true,content:[{type:'text',text:'HEAD_AGENT_UPSTREAM_HTTP_'+response.status+'; inspect native readback before retry.'}]};
      const data=await response.json();
      return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};
    }catch{return {isError:true,content:[{type:'text',text:'HEAD_AGENT_UPSTREAM_UNCERTAIN; use same request id and native readback.'}]};}
  };
  function add(name,description,shape,read,fn){
    names.push(name);mcp.registerTool(name,{description,inputSchema:z.strictObject(shape),annotations:{readOnlyHint:read,destructiveHint:false,idempotentHint:true,openWorldHint:false}},async args=>{
      // Defense in depth: validation even for a direct callback invocation.
      const parsed=z.strictObject(shape).safeParse(args);
      if(!parsed.success)return {isError:true,content:[{type:'text',text:'HEAD_AGENT_INVALID_INPUT'}]};
      return fn(parsed.data);
    });
  }
  const scope='Model-only Fabric rehearsal. No infrastructure effects, no Founder OS mission authority, no independent verification.';
  add('head_agent_connection_status','Read the authenticated native rehearsal bridge status. '+scope,{},true,()=>invoke('/status'));
  add('mission_start','Create a durable rehearsal binding. '+scope,{objective:z.string().min(8).max(1500),criteria:z.array(z.string().min(1).max(300)).min(1).max(8),request_id:rid},false,a=>invoke('/missions','POST',a));
  add('agent_spawn','Queue a model-only native specialist task in the mission. '+scope,{mission_id:mid,role:z.string().min(3).max(60),task:z.string().min(8).max(3000),request_id:rid},false,({mission_id,...body})=>invoke('/missions/'+mission_id+'/agents','POST',body));
  add('agent_message','Queue a follow-up revision using the previous result in the same stable session. '+scope,{mission_id:mid,session_id:sid,message:z.string().min(8).max(2000),request_id:rid},false,({mission_id,session_id,...body})=>invoke('/missions/'+mission_id+'/agents/'+session_id+'/messages','POST',body));
  add('mission_status','Read native task states, results, attempts, timestamps and hashes. '+scope,{mission_id:mid},true,({mission_id})=>invoke('/missions/'+mission_id));
  // No approval, reconcile, transfer, arbitrary operation, fake completion, or destructive action.
  return names;
}
