import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {workspaceContextScope,keyGrant,operationGrant} from '../src/agent-access.mjs';
import {workspaceContextGrantOwned,hasWorkspaceContextGrant,listWorkspaceContext,readWorkspaceContext} from '../src/workspace-context-read.mjs';
const owner='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const project='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', adjacent='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', foreign='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const agent='dddddddd-dddd-4ddd-8ddd-dddddddddddd', otherAgent='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const doc='f1111111-1111-4111-8111-111111111111', otherDoc='f2222222-2222-4222-8222-222222222222';
const principal={id:owner,key_id:'fixture',scopes:[workspaceContextScope(project)]};
async function fixture(){
 const db=new PGlite();
 await db.exec(`CREATE TABLE accounts(id uuid PRIMARY KEY);
 CREATE TABLE chat_projects(id uuid PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id),name text NOT NULL,instructions text NOT NULL DEFAULT '',updated_at timestamptz NOT NULL DEFAULT now(),archived_at timestamptz,UNIQUE(id,owner_id));
 CREATE TABLE chat_agents(id uuid PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id),name text NOT NULL,instructions text NOT NULL,provider text NOT NULL,model text NOT NULL,source text NOT NULL DEFAULT 'none',project_id uuid,version integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now(),archived_at timestamptz, FOREIGN KEY(project_id,owner_id) REFERENCES chat_projects(id,owner_id));
 CREATE TABLE chat_project_documents(id uuid PRIMARY KEY,owner_id uuid NOT NULL,project_id uuid NOT NULL,name text NOT NULL,content text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(project_id,owner_id) REFERENCES chat_projects(id,owner_id));`);
 const query=(sql,args)=>db.query(sql,args);
 await query('INSERT INTO accounts VALUES($1),($2)',[owner,other]);
 await query("INSERT INTO chat_projects(id,owner_id,name,instructions) VALUES($1,$2,'Owner project','Reviewed coding rule'),($3,$2,'Other project','PRIVATE_OTHER_PROJECT'),($4,$5,'Foreign project','PRIVATE_FOREIGN')",[project,owner,adjacent,foreign,other]);
 await query("INSERT INTO chat_agents(id,owner_id,name,instructions,provider,model,project_id) VALUES($1,$2,'Head role','Plan, test, report','deepseek','fixture-model',$3),($4,$2,'Neighbor role','PRIVATE_OTHER_ROLE','deepseek','fixture-model',$5)",[agent,owner,project,otherAgent,adjacent]);
 await query("INSERT INTO chat_project_documents(id,owner_id,project_id,name,content) VALUES($1,$2,$3,'Coding policy',$4),($5,$2,$6,'Neighbor document','PRIVATE_OTHER_DOC')",[doc,owner,project,'reviewed rules '.repeat(400),otherDoc,adjacent]);
 return {db,query};
}
test('explicit exact project grant issuance, no generic scopes or archived workspace',async()=>{
 const {db,query}=await fixture();try{
 assert.equal(operationGrant(workspaceContextScope(project)),true);
 assert.equal(operationGrant('workspace:context:read:*'),false);
 assert.deepEqual(keyGrant({scopes:[workspaceContextScope(project)],expires_in_seconds:60}),{scopes:[workspaceContextScope(project)],expiresIn:60});
 assert.equal(hasWorkspaceContextGrant(principal),true);
 assert.equal(hasWorkspaceContextGrant({id:owner,scopes:null}),false);
 assert.equal(await workspaceContextGrantOwned(owner,workspaceContextScope(project),query),true);
 assert.equal(await workspaceContextGrantOwned(other,workspaceContextScope(project),query),false);
 await query('UPDATE chat_projects SET archived_at=now() WHERE id=$1',[project]);
 assert.equal(await workspaceContextGrantOwned(owner,workspaceContextScope(project),query),false);
 await assert.rejects(()=>listWorkspaceContext(principal,{project_id:project},query),/NOT_AUTHORIZED/);
 }finally{await db.close()}
});
test('native role/rule context actual SQL, exact revision, bounded excerpt, no inferred authority',async()=>{
 const {db,query}=await fixture();try{
 const catalog=await listWorkspaceContext(principal,{project_id:project},query);
 assert.equal(catalog.agents.length,1);assert.equal(catalog.agents[0].id,agent);assert.equal(catalog.documents[0].id,doc);
 assert.ok(!JSON.stringify(catalog).includes('Reviewed coding rule'));
 assert.ok(!JSON.stringify(catalog).includes('reviewed rules'));
 assert.ok(!JSON.stringify(catalog).includes('PRIVATE_'));
 const chosen={project_id:project,revision:catalog.revision,agent_id:agent,agent_version:1,document_ids:[doc]};
 const result=await readWorkspaceContext(principal,chosen,query);
 assert.equal(result.context.project.instructions,'Reviewed coding rule');
 assert.equal(result.context.agent.instructions,'Plan, test, report');
 assert.equal(result.context.documents[0].excerpt.length,4000);
 assert.equal(result.context.documents[0].truncated,true);assert.match(result.context.documents[0].content_sha256,/^[a-f0-9]{64}$/);
 assert.equal(result.execution_authorized,false);assert.equal(result.provider_invoked,false);
 assert.ok(!JSON.stringify(result).includes('PRIVATE_'));
 assert.equal((await readWorkspaceContext(principal,chosen,query)).content_sha256,result.content_sha256);
 await assert.rejects(()=>readWorkspaceContext(principal,{...chosen,document_ids:[otherDoc]},query),/NOT_AUTHORIZED/);
 await assert.rejects(()=>readWorkspaceContext(principal,{...chosen,agent_id:otherAgent},query),/NOT_AUTHORIZED/);
 await assert.rejects(()=>readWorkspaceContext(principal,{...chosen,agent_version:2},query),/NOT_AUTHORIZED/);
 await query("UPDATE chat_project_documents SET content='changed without timestamp' WHERE id=$1",[doc]);
 await assert.rejects(()=>readWorkspaceContext(principal,chosen,query),/REVISION_CHANGED/);
 const changed=await listWorkspaceContext(principal,{project_id:project},query);
 assert.notEqual(changed.revision,catalog.revision);
 await query("UPDATE chat_agents SET version=2,instructions='new rule',updated_at=now() WHERE id=$1",[agent]);
 await assert.rejects(()=>readWorkspaceContext(principal,chosen,query),/REVISION_CHANGED/);
 }finally{await db.close()}
});
test('legacy key, different owner or project denied before reading, no wildcard authority',async()=>{
 const {db,query}=await fixture();try{
 let count=0; const counted=(...a)=>{count++;return query(...a)};
 await assert.rejects(()=>listWorkspaceContext({id:owner,scopes:null},{project_id:project},counted),/NOT_AUTHORIZED/);
 await assert.rejects(()=>listWorkspaceContext(principal,{project_id:adjacent},counted),/NOT_AUTHORIZED/);
 assert.equal(count,0);
 await assert.rejects(()=>listWorkspaceContext({...principal,id:other},{project_id:project},counted),/NOT_AUTHORIZED/);
 assert.equal(count,1);
 }finally{await db.close()}
});

test('actual existing MCP registration and owner-only key issuance bind the project context port',()=>{
 const m=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');
 const s=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
 assert.match(m,/if\(!directoryPlugin&&hasWorkspaceContextGrant\(principal\)\)/);
 assert.match(m,/registerTrackedTool\('list_workspace_project_context'.*safeContext\(listWorkspaceContext\)/);
 assert.match(m,/registerTrackedTool\('read_workspace_project_context'.*safeContext\(readWorkspaceContext\)/);
 assert.match(s,/app.post\('\/api\/keys',auth/);
 assert.match(s,/workspaceContextGrantOwned\(req.user.id,scope,q\)/);
 assert.ok(!m.includes('workspace:context:read:*'));
});

test('owner Studio offers exact active project scope, never raw content or caller key selection',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const assets=readFileSync(new URL('../src/workspace-assets.mjs',import.meta.url),'utf8');
 assert.match(html,/value="workspace-context"/);
 assert.match(html,/id="key-context-project"/);
 assert.match(app,/workspace:context:read:'\+contextProject.value/);
 assert.match(app,/generation!==contextKeyGeneration/);
 assert.match(assets,/project-context-options.*SELECT id,name,updated_at FROM chat_projects WHERE owner_id=\$1 AND archived_at IS NULL/);
 assert.match(app,/request\('POST','\/api\/keys',\{label:\$\('#key-label'\)\.value,scopes,expires_in_seconds\}/);
});
