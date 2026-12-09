import {createHash} from 'node:crypto';
import {q} from './db.mjs';
import {executeManagedWrite,writeDefinition,writeAllowed} from './managed-write.mjs';
import {writeScope} from './agent-access.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const toolName=/^[a-z][a-z0-9_]{1,59}$/;
const hash=v=>createHash('sha256').update(v).digest('hex');
export function writeNodeBinding(node){
 if(!uuid.test(node.server_id||'')||!uuid.test(node.grant_id||'')||!toolName.test(node.tool||'')||!(/^[a-f0-9]{64}$/.test(node.tool_fingerprint||''))||!node.args||typeof node.args!=='object'||Array.isArray(node.args)||Object.hasOwn(node.args,'request_id'))throw Error('INVALID_WORKFLOW_WRITE_NODE');
 return {server_id:node.server_id,grant_id:node.grant_id,tool:node.tool,tool_fingerprint:node.tool_fingerprint};
}
export function workflowWriteFingerprint(tool){
 writeDefinition(tool);
 return hash(JSON.stringify([tool.id,tool.name,tool.method,tool.url,tool.params,tool.write_policy]));
}
export function workflowWriteRequestId(run,node){if(!uuid.test(run)||!(/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(node)))throw Error('INVALID_RUN_ID');return hash('workflow-write-v1:'+run+':'+node)}
export async function discoverWorkflowWrites(owner,query=q){
 // Only an unexpired explicit grant for an owner-controlled private published
 // server can be bound. Never expose key hashes or upstream credentials.
 const {rows}=await query(`SELECT s.id AS server_id,s.name AS server_name,t.id,t.name,t.method,t.url,t.params,t.write_policy,k.id AS grant_id,k.label AS grant_label,k.expires_at
 FROM servers s JOIN tools t ON t.server_id=s.id
 JOIN api_keys k ON k.owner_id=s.owner_id AND ('managed:write:'||s.id::text||':'||t.name)=ANY(k.scopes)
 JOIN server_upstream_keys u ON u.server_id=s.id
 WHERE s.owner_id=$1 AND s.visibility='private' AND s.status='published' AND t.method IN ('POST','PUT','PATCH','DELETE') AND t.write_policy IS NOT NULL
 AND k.revoked_at IS NULL AND k.expires_at>now() AND k.oauth_resource IS NULL
 ORDER BY s.name,t.name,k.expires_at DESC LIMIT 100`,[owner]);
 return rows.flatMap(t=>{try{return [{server_id:t.server_id,server_name:t.server_name,tool:t.name,tool_fingerprint:workflowWriteFingerprint(t),method:t.method,params:t.params,grant_id:t.grant_id,grant_label:t.grant_label,expires_at:t.expires_at,side_effect:t.write_policy.side_effect}]}catch{return []}});
}
export async function runWorkflowWrite({owner,run,node,args,shouldStop=async()=>false,query=q,execute=executeManagedWrite}){
 const binding=writeNodeBinding({...node,args});
 const row=(await query(`SELECT s.id AS server_id,s.owner_id,s.visibility,s.status,t.id,t.name,t.method,t.url,t.params,t.write_policy,k.scopes
 FROM servers s JOIN tools t ON t.server_id=s.id JOIN api_keys k ON k.owner_id=s.owner_id
 WHERE s.owner_id=$1 AND s.id=$2 AND t.name=$3 AND k.id=$4 AND k.revoked_at IS NULL AND k.expires_at>now() AND k.oauth_resource IS NULL
 AND s.visibility='private' AND s.status='published'`,[owner,binding.server_id,binding.tool,binding.grant_id])).rows[0];
 if(!row||!row.scopes?.includes(writeScope(binding.server_id,binding.tool)))throw Error('WORKFLOW_WRITE_GRANT_REQUIRED');
 if(workflowWriteFingerprint(row)!==binding.tool_fingerprint)throw Error('WORKFLOW_WRITE_TOOL_CHANGED');
 const server={id:row.server_id,owner_id:row.owner_id,visibility:row.visibility};
 const principal={id:owner,scopes:row.scopes};
 if(!writeAllowed(server,row,principal))throw Error('WORKFLOW_WRITE_GRANT_REQUIRED');
 if(await shouldStop())throw Error('WORKFLOW_CANCELLED');
 const receipt=await execute(server,row,{...args,request_id:workflowWriteRequestId(run,node.id)},principal);
 // Existing ledger replays a verified receipt. Unknown effects are not
 // dispatched again on lease recovery or retry; a new run is a new intention.
 if(!receipt.verified)throw Error('WORKFLOW_WRITE_OUTCOME_UNKNOWN');
 return {source:'foundry-managed-write',verified:true,receipt};
}
