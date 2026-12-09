import {Router} from 'express';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {pool,q,sessionAccount,requireAuth} from './db.mjs';
import {sha,token,passwordHash} from './security.mjs';
import {recordActivation} from './activation.mjs';
const providers={
 google:{authorize:'https://accounts.google.com/o/oauth2/v2/auth',exchange:'https://oauth2.googleapis.com/token',scope:'openid email profile'},
 github:{authorize:'https://github.com/login/oauth/authorize',exchange:'https://github.com/login/oauth/access_token',scope:'read:user user:email'}
};
const random=()=>randomBytes(32).toString('base64url');
export function safeReturn(value){
 if(typeof value!=='string'||value.length>4096||!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return '/#studio';
 try{const u=new URL(value,'https://foundry.invalid');if(u.origin!=='https://foundry.invalid')return '/#studio';
 if(u.pathname==='/judgeme.html')return '/judgeme.html';
 if(u.pathname==='/google-workspace')return '/google-workspace';
 if(['/oauth/authorize','/oauth/google-workspace/authorize'].includes(u.pathname))return u.pathname+u.search;
 if(u.pathname==='/account.html')return '/account.html';
 if(u.pathname==='/agent-billing')return '/agent-billing';
 if(u.pathname==='/chat'){const p=new URLSearchParams();for(const k of ['project','agent']){const v=u.searchParams.get(k);if(v&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v))p.set(k,v)}return '/chat'+(p.size?'?'+p:'')}
 if(['/workspace-assets','/workflows','/workspace'].includes(u.pathname))return u.pathname;
 return '/#studio';}catch{return '/#studio'}
}
function root(name){const value=((name==='google'&&process.env.FOUNDRY_GOOGLE_AUTH_ORIGIN)||process.env.PUBLIC_URL||'').replace(/\/$/,'');try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value?value:null}catch{return null}}
export function providerConfig(name){if(!Object.hasOwn(providers,name))return null;const p=providers[name],prefix='FOUNDRY_'+name.toUpperCase();const id=process.env[prefix+'_CLIENT_ID'],secret=process.env[prefix+'_CLIENT_SECRET'],origin=root(name);return id&&secret&&origin?{...p,id,secret,origin,callback:origin+'/api/auth/social/'+name+'/callback'}:null}
export const pkceChallenge=verifier=>createHash('sha256').update(verifier).digest('base64url');
function cookieValue(req,name){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''}
const cookieOptions={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:600000};
const identityCookie='mcpf_identity_flow';
const canonicalIdentityOrigin='https://mcp.noetfield.com',legacyIdentityOrigin='https://mcp-foundry-web-production.up.railway.app';
export function legacyCallbackForward(name,host,cfg,browser,query){
 // Preserve the registered GitHub redirect_uri for token exchange. The canonical
 // browser must still present its original cookie and consume its one-use state.
 if(name!=='github'||host!==new URL(legacyIdentityOrigin).host||cfg?.origin!==legacyIdentityOrigin||browser)return null;
 const {state,code,error}=query||{};
 if(typeof state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(state))return null;
 if((typeof code!=='string'||!code||code.length>2048)&&(typeof error!=='string'||!/^[a-z_]{1,80}$/.test(error)))return null;
 const target=new URL('/api/auth/social/github/callback',canonicalIdentityOrigin);
 target.searchParams.set('state',state);
 if(typeof error==='string'&&/^[a-z_]{1,80}$/.test(error))target.searchParams.set('error',error);
 else target.searchParams.set('code',code);
 return target.href
}
export function destination(path,error){
 const u=new URL(safeReturn(path),'https://foundry.invalid');
 if(error&&['/','/chat','/workspace','/workspace-assets','/workflows','/agent-billing'].includes(u.pathname)){
  const signin=new URL('/signin',u.origin);signin.searchParams.set('next',u.pathname==='/'?'/chat':u.pathname+u.search);signin.searchParams.set('auth_error',error);return signin.pathname+signin.search;
 }
 if(error)u.searchParams.set('auth_error',error);return u.pathname+u.search+u.hash
}
async function begin(req,res,name,intent,returnTo){
 const cfg=providerConfig(name);if(!cfg)return res.status(503).json({error:'IDENTITY_PROVIDER_UNAVAILABLE'});
 if(name==='google'&&process.env.FOUNDRY_GOOGLE_AUTH_ORIGIN&&req.get('host')!==new URL(cfg.origin).host){
  if(intent==='link')return res.status(409).json({error:'SIGN_IN_ON_CANONICAL_DOMAIN',url:cfg.origin+'/account.html'});
  const target=new URL('/api/auth/social/google/start',cfg.origin);target.searchParams.set('return_to',safeReturn(returnTo));return res.redirect(303,target.href);
 }
 const session=intent==='link'?await sessionAccount(req):null;if(intent==='link'&&!session)return res.status(401).json({error:'LOGIN_REQUIRED'});
 const state=random(),browser=random(),verifier=random();
 await q('DELETE FROM identity_flows WHERE expires_at<now()');
 await q("INSERT INTO identity_flows(state_hash,browser_hash,provider,verifier,return_to,session_hash,account_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes')",[sha(state),sha(browser),name,verifier,safeReturn(returnTo),session?.sessionHash||null,session?.account.id||null]);
 res.cookie(identityCookie,browser,cookieOptions);
 const u=new URL(cfg.authorize);for(const [k,v] of Object.entries({client_id:cfg.id,redirect_uri:cfg.callback,response_type:'code',scope:cfg.scope,state,code_challenge:pkceChallenge(verifier),code_challenge_method:'S256'}))u.searchParams.set(k,v);if(name==='google')u.searchParams.set('prompt','select_account');
 res.set('Cache-Control','no-store');return intent==='link'?res.json({authorize_url:u.href}):res.redirect(303,u.href)
}
export function providerFailure(code){
 const codes={invalid_client:'OAUTH_CLIENT_CONFIGURATION',unauthorized_client:'OAUTH_CLIENT_CONFIGURATION',redirect_uri_mismatch:'OAUTH_CALLBACK_CONFIGURATION',invalid_grant:'OAUTH_CODE_REJECTED',access_denied:'AUTH_CANCELLED',org_internal:'OAUTH_ACCESS_RESTRICTED',admin_policy_enforced:'OAUTH_ACCESS_RESTRICTED'};
 return typeof code==='string'&&Object.hasOwn(codes,code)?codes[code]:'PROVIDER_REQUEST_FAILED';
}
async function requestJson(url,options={}){const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});let data;try{data=await response.json()}catch{throw Error('PROVIDER_REQUEST_FAILED')}if(!response.ok||data?.error)throw Error(providerFailure(data?.error));return data}
export function verifiedIdentity(name,profile,emails=[]){
 const email=name==='google'?(profile.email_verified===true?profile.email:null):emails.find(x=>x.primary===true&&x.verified===true)?.email;
 const subject=name==='google'?profile.sub:profile.id;
 if(typeof email!=='string'||email.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!subject||String(subject).length>200)throw Error('VERIFIED_EMAIL_REQUIRED');
 return {subject:String(subject),email:email.toLowerCase(),...(name==='google'&&profile.email_verified===true&&(email.toLowerCase().endsWith('@gmail.com')||(typeof profile.hd==='string'&&profile.hd.length>0))?{authoritativeEmail:true}:{})}
}
async function identify(name,cfg,code,verifier){
 const data=await requestJson(cfg.exchange,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cfg.id,client_secret:cfg.secret,code,code_verifier:verifier,redirect_uri:cfg.callback,grant_type:'authorization_code'})});
 if(typeof data.access_token!=='string'||!data.access_token)throw Error('PROVIDER_TOKEN_MISSING');
 const headers={Authorization:'Bearer '+data.access_token,Accept:'application/json','User-Agent':'MCP-Foundry'};
 if(name==='google')return verifiedIdentity(name,await requestJson('https://openidconnect.googleapis.com/v1/userinfo',{headers}));
 const [profile,emails]=await Promise.all([requestJson('https://api.github.com/user',{headers}),requestJson('https://api.github.com/user/emails',{headers})]);return verifiedIdentity(name,profile,emails)
}
export function canUseExistingGoogleAccount(name,identity,existing,prior){
 // Restrict automatic matching to consumer Gmail, whose addresses Google does
 // not reassign; Workspace/third-party addresses may change owners.
 return name==='google'&&identity.authoritativeEmail===true&&identity.email.endsWith('@gmail.com')&&!!existing?.email_verified_at&&(!prior||prior.subject===identity.subject);
}
// A trusted Google identity may reclaim a previously unverified, unused
// signup. Never inherit another person's credentials, resources or memberships.
// The caller holds the account row FOR UPDATE, blocking FK-backed inserts.
export async function recoverUnusedGoogleAccount(db,name,identity,existing,prior){
 if(name!=='google'||identity.authoritativeEmail!==true||existing.email_verified_at||prior||existing.plan!=='free'||existing.stripe_customer_id||typeof existing.password_hash!=='string'||existing.password_hash==='SOCIAL_ONLY')return false;
 // Check every account foreign key, including future tables. Signup telemetry
 // and an unused referral link are not credentials or customer resources.
 const refs=(await db.query(`SELECT n.nspname AS schema_name,t.relname AS table_name,a.attname AS column_name
  FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
  WHERE c.contype='f' AND c.confrelid='public.accounts'::regclass`)).rows;
 const excluded=new Set(['public.activation_events.account_id','public.growth_links.owner_id']);
 const identifiers=x=>'"'+String(x).replaceAll('"','""')+'"';
 const guarded=refs.filter(r=>!excluded.has(r.schema_name+'.'+r.table_name+'.'+r.column_name));
 if(!guarded.length)return false; // missing schema evidence is not an empty account
 const predicates=guarded.map(r=>'SELECT 1 FROM '+identifiers(r.schema_name)+'.'+identifiers(r.table_name)+' WHERE '+identifiers(r.column_name)+'=$1');
 const result=await db.query('SELECT 1 FROM ('+predicates.join(' UNION ALL ')+') AS account_resources LIMIT 1',[existing.id]);
 if(result.rowCount)return false;
 // No prior login method/session/entitlement/resource remains. Disable the
 // unverified password atomically, before linking Google or issuing a session.
 const updated=await db.query("UPDATE accounts SET password_hash='SOCIAL_ONLY',email_verified_at=now() WHERE id=$1 AND email_verified_at IS NULL AND password_hash=$2",[existing.id,existing.password_hash]);
 return updated.rowCount===1;
}
export async function resolveAccount(name,identity,flow,req,{connect=()=>pool.connect(),activation=recordActivation}={}){

 const current=flow.account_id?await sessionAccount(req):null;
 if(flow.account_id&&(!current||current.account.id!==flow.account_id||current.sessionHash!==flow.session_hash))throw Error('LINK_SESSION_EXPIRED');
 const db=await connect();try{await db.query('BEGIN');
 const linked=(await db.query('SELECT account_id FROM account_identities WHERE provider=$1 AND subject=$2',[name,identity.subject])).rows[0];
 let accountId,created=false;
 if(flow.account_id){if(linked&&linked.account_id!==flow.account_id)throw Error('IDENTITY_ALREADY_LINKED');accountId=flow.account_id;
 if(!linked){if(current.account.email!==identity.email)throw Error('IDENTITY_EMAIL_MISMATCH');await db.query('INSERT INTO account_identities(provider,subject,account_id) VALUES($1,$2,$3)',[name,identity.subject,accountId])}}
 else if(linked)accountId=linked.account_id;
 else{
 // An authoritative Google identity can enter a previously verified account
 // without a GitHub or password prerequisite. Never attach to unverified accounts
 // or replace an existing Google subject (including recycled Workspace addresses).
 const existing=(await db.query('SELECT id,email_verified_at,password_hash,plan,stripe_customer_id FROM accounts WHERE email=$1 FOR UPDATE',[identity.email])).rows[0];
 if(existing){
  const prior=(await db.query('SELECT subject FROM account_identities WHERE provider=$1 AND account_id=$2',[name,existing.id])).rows[0];
  if(!canUseExistingGoogleAccount(name,identity,existing,prior)&&!await recoverUnusedGoogleAccount(db,name,identity,existing,prior))throw Error('SIGN_IN_TO_LINK');
  accountId=existing.id;
 }else{accountId=randomUUID();await db.query('INSERT INTO accounts(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now())',[accountId,identity.email,'SOCIAL_ONLY']);created=true}
 await db.query('INSERT INTO account_identities(provider,subject,account_id) VALUES($1,$2,$3) ON CONFLICT(provider,subject) DO NOTHING',[name,identity.subject,accountId]);
 const bound=(await db.query('SELECT account_id FROM account_identities WHERE provider=$1 AND subject=$2',[name,identity.subject])).rows[0];
 if(bound?.account_id!==accountId)throw Error('IDENTITY_ALREADY_LINKED');
 }
 if(flow.account_id)await db.query('UPDATE accounts SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1',[accountId]);
 const sid=token();await db.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '14 days')",[sha(sid),accountId]);await db.query('COMMIT');if(created)await activation('account_created',accountId).catch(()=>{});return sid
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
}
export function socialIdentityRouter({passkey=()=>false,email=()=>false}={}){const router=Router();
 router.get('/api/auth/providers',(_req,res)=>{res.set('Cache-Control','no-store');res.json({google:!!providerConfig('google'),github:!!providerConfig('github'),passkey:passkey(_req),email:email()})});
 router.get('/api/auth/social/:provider/start',(req,res)=>begin(req,res,req.params.provider,'login',req.query.return_to));
 router.post('/api/auth/social/:provider/link',requireAuth,(req,res)=>begin(req,res,req.params.provider,'link','/account.html'));
 router.get('/api/auth/social/:provider/callback',async(req,res)=>{
 res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');
 const name=req.params.provider;let back='/chat',stage='state';try{const cfg=providerConfig(name),state=req.query.state,browser=cookieValue(req,identityCookie);
 const forward=legacyCallbackForward(name,req.hostname,cfg,browser,req.query);if(forward)return res.redirect(303,forward);
 if(!cfg||typeof state!=='string'||state.length>128||!browser)throw Error('INVALID_STATE');
 const flow=(await q('DELETE FROM identity_flows WHERE state_hash=$1 AND browser_hash=$2 AND provider=$3 AND expires_at>now() RETURNING *',[sha(state),sha(browser),name])).rows[0];
 if(!flow)throw Error('INVALID_STATE');back=flow.return_to;res.clearCookie(identityCookie,{path:'/'});
 if(req.query.error)throw Error(providerFailure(req.query.error));
 if(typeof req.query.code!=='string'||req.query.code.length>2048)throw Error('AUTH_CANCELLED');
 stage='provider';const identity=await identify(name,cfg,req.query.code,flow.verifier);
 stage='account';const sid=await resolveAccount(name,identity,flow,req);res.cookie('mcpf_session',sid,{...cookieOptions,maxAge:14*86400000});return res.redirect(303,destination(back))
 }catch(e){const code=['INVALID_STATE','AUTH_CANCELLED','SIGN_IN_TO_LINK','IDENTITY_EMAIL_MISMATCH','IDENTITY_ALREADY_LINKED','LINK_SESSION_EXPIRED','VERIFIED_EMAIL_REQUIRED','OAUTH_CLIENT_CONFIGURATION','OAUTH_CALLBACK_CONFIGURATION','OAUTH_CODE_REJECTED','OAUTH_ACCESS_RESTRICTED'].includes(e.message)?e.message:'SOCIAL_LOGIN_FAILED';console.warn('social_login_failed',{provider:Object.hasOwn(providers,name)?name:'unknown',stage,code});return res.redirect(303,destination(back,code))}
 });
 router.get('/api/auth/identities',requireAuth,async(req,res)=>{const rows=(await q('SELECT provider FROM account_identities WHERE account_id=$1 ORDER BY provider',[req.user.id])).rows;const a=(await q('SELECT password_hash,email_verified_at FROM accounts WHERE id=$1',[req.user.id])).rows[0];res.json({providers:rows.map(x=>x.provider),has_password:a?.password_hash!=='SOCIAL_ONLY',email_verified:!!a?.email_verified_at})});
 router.post('/api/auth/set-initial-password',requireAuth,async(req,res)=>{let hash;try{hash=passwordHash(req.body?.password)}catch{return res.status(400).json({error:'INVALID_PASSWORD'})}const result=await q("UPDATE accounts SET password_hash=$1 WHERE id=$2 AND password_hash='SOCIAL_ONLY'",[hash,req.user.id]);return result.rowCount?res.json({ok:true}):res.status(409).json({error:'PASSWORD_ALREADY_SET'})});
 return router
}
