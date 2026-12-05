import express from 'express';
import {randomUUID} from 'node:crypto';
import {q,pool,requireAuth} from './db.mjs';
import {validId,projectInput,knowledgeInput,agentInput} from './workspace-assets.mjs';
import {workflowInput} from './native-workflows.mjs';
const fail=(res,status,error)=>res.status(status).json({error});
export const orgRoles=Object.freeze(['viewer','editor']);
export const assetKinds=Object.freeze(['project','agent','workflow']);
export function organizationName(value){if(typeof value!=='string'||!value.trim()||value.length>100)throw Error('INVALID_ORGANIZATION_NAME');return value.trim()}
export function canPublish(role){return role==='owner'||role==='editor'}
export async function initOrganizations(){
 await q(`CREATE TABLE IF NOT EXISTS foundry_organizations(
 id uuid PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,name text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS foundry_organization_members(
 org_id uuid NOT NULL REFERENCES foundry_organizations(id) ON DELETE CASCADE,account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('viewer','editor')),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(org_id,account_id));
 CREATE TABLE IF NOT EXISTS foundry_organization_invites(
 id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES foundry_organizations(id) ON DELETE CASCADE,invitee_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('viewer','editor')),status text NOT NULL DEFAULT 'pending',expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 UNIQUE(org_id,invitee_id));
 CREATE TABLE IF NOT EXISTS foundry_organization_assets(
 id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES foundry_organizations(id) ON DELETE CASCADE,publisher_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('project','agent','workflow')),source_id uuid NOT NULL,name text NOT NULL,snapshot jsonb NOT NULL,
 published_at timestamptz NOT NULL DEFAULT now(),UNIQUE(org_id,publisher_id,kind,source_id));
 CREATE INDEX IF NOT EXISTS foundry_org_member_account ON foundry_organization_members(account_id,org_id);
 CREATE INDEX IF NOT EXISTS foundry_org_asset_library ON foundry_organization_assets(org_id,published_at DESC);`);
}
async function access(owner,org){if(!validId(org))return null;return (await q(`SELECT o.id,o.name,o.owner_id,CASE WHEN o.owner_id=$1 THEN 'owner' ELSE m.role END AS role FROM foundry_organizations o
 LEFT JOIN foundry_organization_members m ON m.org_id=o.id AND m.account_id=$1 WHERE o.id=$2 AND (o.owner_id=$1 OR m.account_id=$1)`,[owner,org])).rows[0]||null}
async function sourceSnapshot(owner,kind,id){
 if(kind==='project'){
  const p=(await q('SELECT name,instructions FROM chat_projects WHERE id=$1 AND owner_id=$2 AND archived_at IS NULL',[id,owner])).rows[0];if(!p)return null;
  const docs=(await q('SELECT name,content FROM chat_project_documents WHERE project_id=$1 AND owner_id=$2 ORDER BY updated_at DESC,id LIMIT 8',[id,owner])).rows;
  return {name:p.name,snapshot:{...p,documents:docs}};
 }
 if(kind==='agent'){
  const a=(await q('SELECT name,instructions,provider,model,source,version FROM chat_agents WHERE id=$1 AND owner_id=$2 AND archived_at IS NULL',[id,owner])).rows[0];if(!a)return null;
  return {name:a.name,snapshot:{...a,project_id:null}};
 }
 const w=(await q('SELECT name,nodes,version FROM native_workflows WHERE id=$1 AND owner_id=$2',[id,owner])).rows[0];
 return w?{name:w.name,snapshot:w}:null;
}
export function validateSharedSnapshot(kind,value){
 if(kind==='project'){
  if(!Array.isArray(value?.documents)||value.documents.length>8)throw Error('INVALID_PROJECT_SNAPSHOT');
  return {...projectInput(value),documents:value.documents.map(knowledgeInput)};
 }
 if(kind==='agent')return agentInput({...value,project_id:null});
 if(kind==='workflow')return workflowInput(value);
 throw Error('INVALID_ASSET_KIND');
}
async function importAsset(actor,kind,snapshot){
 const value=validateSharedSnapshot(kind,snapshot),id=randomUUID(),client=await pool.connect();
 try{await client.query('BEGIN');
 if(kind==='project'){
  await client.query('INSERT INTO chat_projects(id,owner_id,name,instructions) VALUES($1,$2,$3,$4)',[id,actor,value.name,value.instructions]);
  for(const d of value.documents)await client.query('INSERT INTO chat_project_documents(id,owner_id,project_id,name,content) VALUES($1,$2,$3,$4,$5)',[randomUUID(),actor,id,d.name,d.content]);
 }else if(kind==='agent'){
  await client.query('INSERT INTO chat_agents(id,owner_id,name,instructions,provider,model,source,project_id) VALUES($1,$2,$3,$4,$5,$6,$7,NULL)',[id,actor,value.name,value.instructions,value.provider,value.model,value.source]);
  await client.query('INSERT INTO chat_agent_versions(agent_id,owner_id,version,configuration) VALUES($1,$2,1,$3::jsonb)',[id,actor,JSON.stringify(value)]);
 }else await client.query('INSERT INTO native_workflows(id,owner_id,name,nodes) VALUES($1,$2,$3,$4::jsonb)',[id,actor,value.name,JSON.stringify(value.nodes)]);
 await client.query('COMMIT');return {id,name:value.name,kind,credential_copied:false};
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
export function organizationRouter(){
 const r=express.Router();r.use(requireAuth,(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
 r.get('/',async(req,res)=>{const id=req.user.id;const {rows}=await q(`SELECT o.id,o.name,CASE WHEN o.owner_id=$1 THEN 'owner' ELSE m.role END role FROM foundry_organizations o LEFT JOIN foundry_organization_members m ON m.org_id=o.id AND m.account_id=$1 WHERE o.owner_id=$1 OR m.account_id=$1 ORDER BY o.created_at DESC LIMIT 100`,[id]);res.json({organizations:rows})});
 r.post('/',async(req,res)=>{let name;try{name=organizationName(req.body?.name)}catch{return fail(res,400,'INVALID_ORGANIZATION_NAME')}const {rows}=await q("INSERT INTO foundry_organizations(id,owner_id,name) VALUES($1,$2,$3) RETURNING id,name,'owner' AS role",[randomUUID(),req.user.id,name]);res.status(201).json({organization:rows[0]})});
 r.get('/invitations',async(req,res)=>res.json({invitations:(await q("SELECT i.id,i.role,i.expires_at,o.name FROM foundry_organization_invites i JOIN foundry_organizations o ON o.id=i.org_id WHERE i.invitee_id=$1 AND i.status='pending' AND i.expires_at>now() ORDER BY i.expires_at",[req.user.id])).rows}));
 r.post('/invitations/:invite/accept',async(req,res)=>{if(!validId(req.params.invite))return fail(res,404,'INVITE_NOT_FOUND');const {rows}=await q(`WITH accepted AS (UPDATE foundry_organization_invites SET status='accepted' WHERE id=$1 AND invitee_id=$2 AND status='pending' AND expires_at>now() RETURNING org_id,invitee_id,role),
 joined AS (INSERT INTO foundry_organization_members(org_id,account_id,role) SELECT org_id,invitee_id,role FROM accepted ON CONFLICT(org_id,account_id) DO UPDATE SET role=excluded.role RETURNING org_id,role)
 SELECT * FROM joined`,[req.params.invite,req.user.id]);return rows.length?res.json({accepted:true,organization:rows[0]}):fail(res,404,'INVITE_NOT_FOUND')});
 r.get('/:id',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(!a)return fail(res,404,'ORGANIZATION_NOT_FOUND');const members=(await q('SELECT account_id,role FROM foundry_organization_members WHERE org_id=$1 ORDER BY created_at',[a.id])).rows;const assets=(await q('SELECT id,kind,name,publisher_id,published_at FROM foundry_organization_assets WHERE org_id=$1 ORDER BY published_at DESC LIMIT 100',[a.id])).rows;res.json({organization:a,members,assets,billing:{mode:'individual_accounts',shared_entitlements:false,owner_plan:a.role==='owner'?req.user.plan:undefined}})});
 r.post('/:id/invitations',async(req,res)=>{const a=await access(req.user.id,req.params.id),target=req.body?.account_id,role=req.body?.role;if(a?.role!=='owner')return fail(res,403,'ORGANIZATION_OWNER_REQUIRED');if(!validId(target)||target===req.user.id||!orgRoles.includes(role))return fail(res,400,'INVALID_INVITATION');if(!(await q('SELECT id FROM accounts WHERE id=$1',[target])).rowCount)return fail(res,404,'TARGET_ACCOUNT_NOT_FOUND');if((await q('SELECT 1 FROM foundry_organization_members WHERE org_id=$1 AND account_id=$2',[a.id,target])).rowCount)return fail(res,409,'ALREADY_MEMBER');const {rows}=await q("INSERT INTO foundry_organization_invites(id,org_id,invitee_id,role) VALUES($1,$2,$3,$4) ON CONFLICT(org_id,invitee_id) DO UPDATE SET id=excluded.id,role=excluded.role,status='pending',expires_at=now()+interval '7 days' RETURNING id,role,expires_at",[randomUUID(),a.id,target,role]);res.status(201).json({invitation:rows[0]})});
 r.delete('/:id/members/:account',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(a?.role!=='owner')return fail(res,403,'ORGANIZATION_OWNER_REQUIRED');if(!validId(req.params.account))return fail(res,400,'INVALID_ACCOUNT');const {rows}=await q("WITH removed AS (DELETE FROM foundry_organization_members WHERE org_id=$1 AND account_id=$2 RETURNING account_id), revoked AS (UPDATE foundry_organization_invites SET status='revoked' WHERE org_id=$1 AND invitee_id=$2 RETURNING id) SELECT account_id FROM removed",[a.id,req.params.account]);res.json({removed:rows.length>0})});
 r.post('/:id/assets',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(!canPublish(a?.role))return fail(res,403,'ORGANIZATION_EDITOR_REQUIRED');const {kind,source_id,consent}=req.body||{};if(!assetKinds.includes(kind)||!validId(source_id)||consent!==true)return fail(res,400,'EXPLICIT_SHARE_REQUIRED');const item=await sourceSnapshot(req.user.id,kind,source_id);if(!item)return fail(res,404,'OWNED_ASSET_NOT_FOUND');const snap=validateSharedSnapshot(kind,item.snapshot);const data=JSON.stringify(snap);if(data.length>220000)return fail(res,413,'SHARED_ASSET_TOO_LARGE');const {rows}=await q(`INSERT INTO foundry_organization_assets(id,org_id,publisher_id,kind,source_id,name,snapshot) SELECT $1,$2,$3,$4,$5,$6,$7::jsonb WHERE EXISTS (SELECT 1 FROM foundry_organizations o WHERE o.id=$2 AND (o.owner_id=$3 OR EXISTS(SELECT 1 FROM foundry_organization_members m WHERE m.org_id=o.id AND m.account_id=$3 AND m.role='editor'))) ON CONFLICT(org_id,publisher_id,kind,source_id) DO UPDATE SET name=excluded.name,snapshot=excluded.snapshot,published_at=now() RETURNING id,kind,name`,[randomUUID(),a.id,req.user.id,kind,source_id,item.name,data]);return rows.length?res.status(201).json({asset:rows[0],shared_snapshot:true}):fail(res,403,'ORGANIZATION_EDITOR_REQUIRED')});
 r.get('/:id/assets/:asset',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(!a||!validId(req.params.asset))return fail(res,404,'ASSET_NOT_FOUND');const {rows}=await q('SELECT id,kind,name,snapshot,published_at FROM foundry_organization_assets WHERE org_id=$1 AND id=$2',[a.id,req.params.asset]);return rows.length?res.json({asset:rows[0]}):fail(res,404,'ASSET_NOT_FOUND')});
 r.post('/:id/assets/:asset/import',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(!a||!validId(req.params.asset))return fail(res,404,'ASSET_NOT_FOUND');const {rows}=await q(`SELECT x.kind,x.snapshot FROM foundry_organization_assets x JOIN foundry_organizations o ON o.id=x.org_id WHERE x.org_id=$1 AND x.id=$2 AND (o.owner_id=$3 OR EXISTS(SELECT 1 FROM foundry_organization_members m WHERE m.org_id=o.id AND m.account_id=$3))`,[a.id,req.params.asset,req.user.id]);if(!rows.length)return fail(res,404,'ASSET_NOT_FOUND');const item=await importAsset(req.user.id,rows[0].kind,rows[0].snapshot);res.status(201).json({imported:item})});
 r.delete('/:id/assets/:asset',async(req,res)=>{const a=await access(req.user.id,req.params.id);if(!a||!validId(req.params.asset))return fail(res,404,'ASSET_NOT_FOUND');const x=await q("DELETE FROM foundry_organization_assets WHERE org_id=$1 AND id=$2 AND (publisher_id=$3 OR $4='owner')",[a.id,req.params.asset,req.user.id,a.role]);return x.rowCount?res.json({removed:true}):fail(res,404,'ASSET_NOT_FOUND')});
 return r;
}
