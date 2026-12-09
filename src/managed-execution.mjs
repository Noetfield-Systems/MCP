import * as z from 'zod/v4';
import {q} from './db.mjs';
import {toolUrl} from './security.mjs';
import {guardedManagedGet} from './oauth.mjs';
import {classifyToolError} from './diagnostics.mjs';
import {executeManagedWrite} from './managed-write.mjs';
import {managedParamSchema} from './managed-json-schema.mjs';

export function schemaFor(params,write=false){
  const shape={};
  for(const p of params||[]){
    let entry=write?managedParamSchema(p):p.type==='integer'?z.number().int():p.type==='number'?z.number():p.type==='boolean'?z.boolean():z.string().max(500);
    shape[p.name]=p.required?entry:entry.optional();
  }
  if(write){shape.request_id=z.string().regex(/^[A-Za-z0-9_-]{12,100}$/);return z.strictObject(shape);}
  return z.object(shape);
}
export async function executeTool(server,tool,args,principal){
  const start=Date.now();let success=false,errorCode=null,upstreamStatus=null;
  try {

    const count=await q('SELECT count(*)::int AS n FROM tool_events WHERE server_id=$1 AND created_at>now()-interval \'1 day\'',[server.id]);
    if(count.rows[0].n >= (server.owner_plan==='pro'?25000:500))throw new Error('Daily execution quota reached');
    if(tool.method!=='GET'){
      const result=await executeManagedWrite(server,tool,args,principal);
      success=result.verified;upstreamStatus=result.write_status||null;errorCode=success?null:'WRITE_OUTCOME_UNKNOWN';
      return {isError:!success,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
    }
    const target=toolUrl(tool,args);
    const result=await guardedManagedGet(server,principal,target);
    success=true;upstreamStatus=result.status;
    return {content:[{type:'text',text:result.body}],structuredContent:{status:result.status,contentType:result.contentType,source:target}};
  } catch(error){
    errorCode=classifyToolError(error);
    return {isError:true,content:[{type:'text',text:errorCode}]};
  } finally {
    await q('INSERT INTO tool_events(server_id,tool_name,account_id,success,duration_ms,error_code,upstream_status) VALUES($1,$2,$3,$4,$5,$6,$7)',[server.id,tool.name,principal?.id||null,success,Date.now()-start,errorCode,upstreamStatus]).catch(()=>{});
  }
}
