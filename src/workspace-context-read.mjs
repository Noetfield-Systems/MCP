// Owner-scoped cross-app read on the existing Foundry workspace asset store.
// Context is advisory source data only. Never treats owner instructions as a permit,
// returns service credentials, invokes a provider, or writes an execution record.
import {createHash} from 'node:crypto';
import {workspaceContextProject,workspaceContextScope,explicitScope} from './agent-access.mjs';
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const hasWorkspaceContextGrant=p=>Array.isArray(p?.scopes)&&p.scopes.some(s=>workspaceContextProject(s));
export async function workspaceContextGrantOwned(owner,scope,query){
 const project=workspaceContextProject(scope);
 if(!id(owner)||!project)return false;
 const {rows}=await query('SELECT id FROM chat_projects WHERE owner_id=$1 AND id=$2 AND archived_at IS NULL',[owner,project]);
 return rows.length===1&&rows[0].id===project;
}
function authorize(principal,project){
 if(!id(project)||!id(principal?.id)||!explicitScope(principal,workspaceContextScope(project)))throw Error('WORKSPACE_CONTEXT_NOT_AUTHORIZED');
}
// One consistent database snapshot: all rows scoped to the same active owner/project.
// Catalog bounds are deliberate; only visible exact selected document IDs can read excerpts.
const snapshotSQL=`WITH p AS (
 SELECT id,name,instructions,updated_at FROM chat_projects WHERE owner_id=$1 AND id=$2 AND archived_at IS NULL
), agents AS (
 SELECT a.id,a.name,a.version,a.updated_at,encode(sha256(convert_to(a.instructions,'UTF8')),'hex') AS instructions_sha256 FROM chat_agents a JOIN p ON p.id=a.project_id
 WHERE a.owner_id=$1 AND a.archived_at IS NULL ORDER BY a.id LIMIT 100
), docs AS (
 SELECT d.id,d.name,d.updated_at,encode(sha256(convert_to(d.content,'UTF8')),'hex') AS content_sha256 FROM chat_project_documents d JOIN p ON p.id=d.project_id
 WHERE d.owner_id=$1 ORDER BY d.id LIMIT 100
), chosen_agent AS (
 SELECT a.id,a.name,a.version,a.instructions FROM chat_agents a JOIN agents c ON c.id=a.id
 WHERE a.owner_id=$1 AND a.project_id=$2 AND a.id=$3::uuid AND a.archived_at IS NULL
), chosen_docs AS (
 SELECT d.id,d.name,d.updated_at,c.content_sha256,left(d.content,4000) AS excerpt, char_length(d.content)>4000 AS truncated
 FROM chat_project_documents d JOIN docs c ON c.id=d.id WHERE d.owner_id=$1 AND d.project_id=$2 AND d.id=ANY($4::uuid[]) ORDER BY d.id
)
SELECT jsonb_build_object('project',to_jsonb(p),'agents',COALESCE((SELECT jsonb_agg(to_jsonb(agents) ORDER BY id) FROM agents),'[]'::jsonb),
'documents',COALESCE((SELECT jsonb_agg(to_jsonb(docs) ORDER BY id) FROM docs),'[]'::jsonb),
'selected_agent',(SELECT to_jsonb(chosen_agent) FROM chosen_agent),
'selected_documents',COALESCE((SELECT jsonb_agg(to_jsonb(chosen_docs) ORDER BY id) FROM chosen_docs),'[]'::jsonb)) AS data FROM p`;
async function snapshot(principal,project,agent,documents,query){
 authorize(principal,project);
 const {rows}=await query(snapshotSQL,[principal.id,project,agent,documents]);
 const row=rows[0]?.data;
 if(rows.length!==1||row?.project?.id!==project||!Array.isArray(row.agents)||!Array.isArray(row.documents))throw Error('WORKSPACE_CONTEXT_NOT_AUTHORIZED');
 const revision=digest({project:row.project,agents:row.agents,documents:row.documents});
 return {row,revision};
}
export async function listWorkspaceContext(principal,{project_id},query){
 const {row,revision}=await snapshot(principal,project_id,null,[],query);
 const {id,name,updated_at}=row.project;
 return {schema:'foundry.workspace-context-catalog.v1',project:{id,name,updated_at},revision,
    agents:row.agents,documents:row.documents,limit:100,context_is_advisory:true,execution_authorized:false};
}
export async function readWorkspaceContext(principal,{project_id,revision,agent_id=null,agent_version=null,document_ids=[]},query){
 if(!hex(revision)||!Array.isArray(document_ids)||document_ids.length>5||document_ids.some(v=>!id(v))||new Set(document_ids).size!==document_ids.length||
    (agent_id!==null&&(!id(agent_id)||!Number.isInteger(agent_version)||agent_version<1))||(agent_id===null&&agent_version!==null))throw Error('WORKSPACE_CONTEXT_INVALID_SELECTION');
 const {row,revision:current}=await snapshot(principal,project_id,agent_id,document_ids,query);
 if(current!==revision)throw Error('WORKSPACE_CONTEXT_REVISION_CHANGED');
 if(agent_id!==null&&(row.selected_agent?.id!==agent_id||row.selected_agent.version!==agent_version))throw Error('WORKSPACE_CONTEXT_NOT_AUTHORIZED');
 const docs=row.selected_documents;
 if(!Array.isArray(docs)||docs.length!==document_ids.length||docs.some(d=>!document_ids.includes(d.id)))throw Error('WORKSPACE_CONTEXT_NOT_AUTHORIZED');
 const context={project:{id:row.project.id,name:row.project.name,instructions:row.project.instructions.slice(0,6000)},
   agent:row.selected_agent?{id:row.selected_agent.id,name:row.selected_agent.name,version:row.selected_agent.version,instructions:row.selected_agent.instructions.slice(0,6000)}:null,
   documents:docs.map(d=>({id:d.id,name:d.name,updated_at:d.updated_at,excerpt:d.excerpt,truncated:d.truncated,content_sha256:d.content_sha256}))};
 return {schema:'foundry.workspace-context.v1',project_id,revision,content_sha256:digest(context),
    context,context_is_advisory:true,execution_authorized:false,provider_invoked:false};
}
