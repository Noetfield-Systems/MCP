// GitHub App read-only connector (server-side, uncommissioned until a trusted
// owner broker is injected). Separate from social identity and GitHub OAuth App.
// No JWT creation, key issuance, account mutation, or token persistence here.
const HOST='https://api.github.com';
const OPS=Object.freeze({
 repository:{permissions:['metadata']},
 branches:{permissions:['metadata','contents']},
 pull_requests:{permissions:['metadata','pull_requests']},
 pull_request:{permissions:['metadata','pull_requests']}
});
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const decimal=x=>typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x);
const providerId=x=>(typeof x==='number'&&Number.isSafeInteger(x)&&x>0)?String(x):decimal(x)?x:null;
const tokenShape=x=>typeof x==='string'&&/^ghs_[A-Za-z0-9_-]{16,512}$/.test(x);
const name=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(x)&&x!=='.'&&x!=='..';
const fullName=x=>typeof x==='string'&&x.split('/').length===2&&x.split('/').every(name);
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40,64}$/i.test(x);
const text=(x,n)=>typeof x==='string'?x.slice(0,n):null;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.sort().join(',');
const denied=()=>Error('GITHUB_APP_READ_DENIED');
function allowedGrant(g,principal,args,operation,now){
 if(!g||g.ownerId!==principal.id||g.connectionId!==args.connection_id||g.repositoryId!==args.repository_id||g.revoked!==false||g.installationVerified!==true||g.repositorySelection!=='selected'||g.suspended!==false||!decimal(g.appId)||!decimal(g.installationId)||!uuid(g.proofRef)||!tokenShape(g.token)||!Number.isFinite(g.expiresAt)||g.expiresAt<=now||g.expiresAt-now>3600000)return false;
 // The broker must mint a selected-repo token with only the minimum read grants.
 // A write/admin or unknown permission is rejected, not silently narrowed.
 const p=g.permissions;
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!OPS[operation].permissions.includes(k)||p[k]!=='read')||!OPS[operation].permissions.every(k=>p[k]==='read'))return false;
 return true;
}
function scopedRepo(body,repoId){
 if(!body||body.total_count!==1||!Array.isArray(body.repositories)||body.repositories.length!==1)return null;
 const r=body.repositories[0];return providerId(r?.id)===repoId&&fullName(r.full_name)?r.full_name:null;
}
function pull(p,repoId){
 if(!p||!Number.isSafeInteger(p.number)||p.number<1||!['open','closed'].includes(p.state)||providerId(p.base?.repo?.id)!==repoId||!sha(p.head?.sha)||!sha(p.base?.sha))throw denied();
 return {number:p.number,state:p.state,title:text(p.title,160),draft:p.draft===true,base_ref:text(p.base.ref,180),head_ref:text(p.head.ref,180),head_sha:p.head.sha,base_sha:p.base.sha,updated_at:text(p.updated_at,40)};
}
function normalize(data,operation,repoId,repoName){
 if(operation==='repository'){
  if(providerId(data?.id)!==repoId||data.full_name!==repoName)throw denied();
  return {id:repoId,full_name:repoName,private:data.private===true,default_branch:text(data.default_branch,180),archived:data.archived===true};
 }
 if(operation==='branches'){
  if(!Array.isArray(data)||data.length>25||data.some(x=>typeof x?.name!=='string'||x.name.length>180||!sha(x.commit?.sha)))throw denied();
  return data.map(x=>({name:x.name,commit_sha:x.commit.sha,protected:x.protected===true}));
 }
 if(operation==='pull_requests'){
  if(!Array.isArray(data)||data.length>25)throw denied();
  return data.map(p=>pull(p,repoId));
 }
 return pull(data,repoId);
}
/** resolveReadGrant is a reviewed existing server-side owner authority. It must
 * independently verify the App installation identity, selected repo ownership
 * and active consent, issuing a least-privilege short-lived token. No model
 * input or bearer API key supplied by an MCP caller may substitute for it. */
export function createGitHubAppReader({resolveReadGrant,get,now=Date.now}={}){
 if(typeof resolveReadGrant!=='function'||typeof get!=='function'||typeof now!=='function')throw Error('GITHUB_APP_NOT_COMMISSIONED');
 return Object.freeze({
 async read(principal,operation,args){
  if(!uuid(principal?.id)||!Array.isArray(principal.scopes)||!principal.scopes.includes('github-app:read')||!principal.scopes.includes('builder:read')||!Object.hasOwn(OPS,operation)||!exact(args,operation==='pull_request'?['connection_id','repository_id','number']:['connection_id','repository_id'])||!uuid(args.connection_id)||!decimal(args.repository_id)||(operation==='pull_request'&&(!Number.isSafeInteger(args.number)||args.number<1||args.number>2147483647)))throw denied();
  try{
   const g=await resolveReadGrant({ownerId:principal.id,connectionId:args.connection_id,repositoryId:args.repository_id,operation});
   if(!allowedGrant(g,principal,args,operation,now()))throw denied();
   const readJSON=async path=>{
    if(now()>=g.expiresAt)throw denied();
    const output=await get(HOST+path,{authorization:'Bearer '+g.token,authorizedHost:'api.github.com'});
    if(output?.status!==200||typeof output.body!=='string'||output.body.length>262144)throw denied();
    return JSON.parse(output.body);
   };
   // Prove the specific live token cannot enumerate another repository before
   // any repository read. A broker assertion without provider readback is not enough.
   const repoName=scopedRepo(await readJSON('/installation/repositories?per_page=2'),args.repository_id);
   if(!repoName)throw denied();
   let path='/repos/'+repoName.split('/').map(encodeURIComponent).join('/');
   if(operation==='branches')path+='/branches?per_page=25';
   if(operation==='pull_requests')path+='/pulls?state=all&per_page=25';
   if(operation==='pull_request')path+='/pulls/'+args.number;
   const result=normalize(await readJSON(path),operation,args.repository_id,repoName);
   if(now()>=g.expiresAt||JSON.stringify(result).includes(g.token))throw denied();
   // Caller-visible evidence has no token, secret, private file bodies or
   // provider user metadata. Durable receipt is added by existing MCP boundary.
   return {operation,result,source:'github-app-installation',evidence:{installation_id:g.installationId,repository_id:args.repository_id,broker_proof_ref:g.proofRef,token_repository_readback:true,independent_outcome_verified:false}};
  }catch{throw denied()}
 }
 });
}
/** Disabled design contract only. Do not bind to the MCP tool registry, mint
 * a write token, send a GitHub write request or accept an arbitrary ref. */
export function disabledBranchPrContract({repository_id,branch,base_sha}={}){
 if(!decimal(repository_id)||typeof branch!=='string'||!/^agent\/[a-z0-9][a-z0-9-]{0,62}$/.test(branch)||!sha(base_sha))throw Error('INVALID_GITHUB_WRITE_PLAN');
 return {enabled:false,repository_id,branch,base_sha,required:['separate_owner_write_approval','explicit_single_repo_contents_and_pull_requests_write_grant','exact_base_commit_readback','idempotent_branch_creation','non_protected_agent_branch_only','pull_request_verified_readback','durable_outcome_receipt'],note:'No write tool or provider call is implemented.'};
}
