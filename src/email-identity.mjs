import {Router} from 'express';
import {randomBytes,randomUUID} from 'node:crypto';
import {pool,q,sessionAccount} from './db.mjs';
import {sha,token,passwordHash} from './security.mjs';
import {safeReturn} from './social-identity.mjs';
import {recordActivation} from './activation.mjs';
const kinds=new Set(['login','reset','verify']);
const random=()=>randomBytes(32).toString('base64url');
const cookieName='mcpf_email_flow';
const cookieOptions={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:15*60000};
export function emailConfig(){const key=process.env.FOUNDRY_RESEND_API_KEY,from=process.env.FOUNDRY_AUTH_FROM;try{const u=new URL((process.env.PUBLIC_URL||'').replace(/\/$/,''));if(key&&from&&u.protocol==='https:'&&u.origin===u.href.slice(0,-1))return {key,from,origin:u.origin}}catch{}return null}
export function normalizedEmail(value){if(typeof value!=='string')return null;const s=value.trim().toLowerCase();return s.length<=180&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?s:null}
// A pre-provisioned reviewer has no password and must prove mailbox control
// through the existing browser-bound, single-use email login challenge.
export const REVIEWER_EMAIL='mcp-review@theaicompany.org';
export const REVIEWER_PENDING='REVIEWER_EMAIL_PENDING';
export function pendingReviewer(account){return account?.email===REVIEWER_EMAIL&&account.password_hash===REVIEWER_PENDING&&!account.email_verified_at}
export function eligible(kind,account,session){if(kind==='verify')return !!account&&!!session&&account.id===session.account.id;if(kind==='reset')return !!account?.email_verified_at;return kind==='login'&&(!account||!!account.email_verified_at||pendingReviewer(account))}
function browser(req){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1)||''}
async function limited(key,limit,windowMinutes){const bucket=Math.floor(Date.now()/(windowMinutes*60000))*windowMinutes;const row=(await q('INSERT INTO identity_email_limits(bucket,subject,count) VALUES($1,$2,1) ON CONFLICT(bucket,subject) DO UPDATE SET count=identity_email_limits.count+1 RETURNING count',[bucket,sha(windowMinutes+':'+key)])).rows[0];return row.count>limit}
export function emailLink(config,secret){return config.origin+'/email-auth.html#token='+encodeURIComponent(secret)}
async function send(config,to,kind,secret){const action={login:'Sign in to MCP Foundry',reset:'Reset your MCP Foundry password',verify:'Verify your MCP Foundry email'}[kind];const link=emailLink(config,secret);const response=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json','Idempotency-Key':'foundry-auth-'+sha(secret)},body:JSON.stringify({from:config.from,to:[to],subject:action,text:action+'\n\nOpen this link in the browser where you requested it: '+link+'\n\nThis link expires in 15 minutes and can be used once. If you did not request it, ignore this email.'})});if(!response.ok)throw Error('EMAIL_DELIVERY_FAILED')}
export function emailIdentityRouter({deliver=send}={}){const router=Router();
 router.post('/api/auth/email/request',async(req,res)=>{const cfg=emailConfig();if(!cfg)return res.status(503).json({error:'EMAIL_NOT_CONFIGURED'});const kind=req.body?.kind;if(!kinds.has(kind))return res.status(400).json({error:'INVALID_EMAIL_ACTION'});const session=kind==='verify'?await sessionAccount(req):null;if(kind==='verify'&&!session)return res.status(401).json({error:'LOGIN_REQUIRED'});const address=normalizedEmail(session?.account.email||req.body?.email);if(!address)return res.status(400).json({error:'VALID_EMAIL_REQUIRED'});
 // Shared database quotas: protect the sender across instances and restarts.
 if(await limited('global-day',100,1440)||await limited('ip:'+(req.ip||'unknown'),5,15)||await limited('email:'+address,3,15))return res.status(429).json({error:'EMAIL_RATE_LIMIT'});
 await q('DELETE FROM identity_email_limits WHERE bucket<$1',[Math.floor(Date.now()/60000)-2880]);
 await q('DELETE FROM identity_email_tokens WHERE expires_at<now()');
 const account=(await q('SELECT id,email,email_verified_at,password_hash FROM accounts WHERE email=$1',[address])).rows[0];const generic=()=>res.status(202).json({accepted:true,message:'If eligible, a link will arrive shortly. Existing unverified accounts must sign in and verify their email first.'});
 if(!eligible(kind,account,session))return generic();
 const secret=random(),flow=random();await q("INSERT INTO identity_email_tokens(token_hash,browser_hash,email,kind,account_id,session_hash,return_to,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '15 minutes')",[sha(secret),sha(flow),address,kind,account?.id||null,session?.sessionHash||null,safeReturn(req.body?.return_to)]);try{await deliver(address===REVIEWER_EMAIL&&req.hostname==='mcp.noetfield.com'?{...cfg,origin:'https://mcp.noetfield.com'}:cfg,address,kind,secret);res.cookie(cookieName,flow,cookieOptions)}catch{await q('DELETE FROM identity_email_tokens WHERE token_hash=$1',[sha(secret)]);console.error('identity_email_delivery_failed')}return generic()
 });
 router.post('/api/auth/email/inspect',async(req,res)=>{res.set('Cache-Control','no-store');const secret=req.body?.token,flow=browser(req);if(typeof secret!=='string'||secret.length!==43||!flow)return res.status(400).json({error:'INVALID_EMAIL_LINK'});const row=(await q('SELECT kind FROM identity_email_tokens WHERE token_hash=$1 AND browser_hash=$2 AND expires_at>now()',[sha(secret),sha(flow)])).rows[0];return row?res.json({kind:row.kind}):res.status(400).json({error:'INVALID_EMAIL_LINK'})});
 router.post('/api/auth/email/consume',async(req,res)=>{res.set('Cache-Control','no-store');const secret=req.body?.token,flow=browser(req);if(typeof secret!=='string'||secret.length!==43||!flow)return res.status(400).json({error:'INVALID_EMAIL_LINK'});const session=await sessionAccount(req);const db=await pool.connect();let sid,back,kind,createdId;try{await db.query('BEGIN');const row=(await db.query('DELETE FROM identity_email_tokens WHERE token_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING *',[sha(secret),sha(flow)])).rows[0];if(!row)throw Error('INVALID_EMAIL_LINK');kind=row.kind;back=row.return_to;
 let account=(await db.query('SELECT id,email,email_verified_at,password_hash FROM accounts WHERE email=$1 FOR UPDATE',[row.email])).rows[0];if(row.account_id&&account?.id!==row.account_id)throw Error('INVALID_EMAIL_LINK');if(!row.account_id&&account)throw Error('INVALID_EMAIL_LINK');
 if(!eligible(kind,account,session))throw Error('INVALID_EMAIL_LINK');
 if(kind==='verify'){if(session.sessionHash!==row.session_hash)throw Error('INVALID_EMAIL_LINK');await db.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1',[account.id])}
 else if(kind==='reset'){let hash;try{hash=passwordHash(req.body?.password)}catch{throw Error('INVALID_PASSWORD')}await db.query('UPDATE accounts SET password_hash=$1 WHERE id=$2',[hash,account.id]);await db.query('DELETE FROM sessions WHERE account_id=$1',[account.id]);await db.query('DELETE FROM identity_email_tokens WHERE account_id=$1',[account.id])}
 else {if(!account){createdId=randomUUID();await db.query("INSERT INTO accounts(id,email,password_hash,email_verified_at) VALUES($1,$2,'SOCIAL_ONLY',now())",[createdId,row.email]);account={id:createdId}}else if(pendingReviewer(account)){await db.query("UPDATE accounts SET email_verified_at=now(),password_hash='SOCIAL_ONLY' WHERE id=$1 AND email=$2 AND password_hash=$3 AND email_verified_at IS NULL",[account.id,REVIEWER_EMAIL,REVIEWER_PENDING])}sid=token();await db.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '14 days')",[sha(sid),account.id])}
 await db.query('COMMIT')
 }catch(e){await db.query('ROLLBACK');return res.status(400).json({error:e.message==='INVALID_PASSWORD'?'INVALID_PASSWORD':'INVALID_EMAIL_LINK'})}finally{db.release()}
 res.clearCookie(cookieName,{path:'/'});if(kind==='reset')res.clearCookie('mcpf_session',{path:'/'});if(sid)res.cookie('mcpf_session',sid,{...cookieOptions,maxAge:14*86400000});if(createdId)await recordActivation('account_created',createdId).catch(()=>{});return res.json({completed:true,kind,return_to:safeReturn(back)})
 });return router
}
