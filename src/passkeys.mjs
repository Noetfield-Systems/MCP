import {Router} from 'express';
import {randomBytes} from 'node:crypto';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {q,pool,requireAuth,sessionAccount} from './db.mjs';
import {sha,token} from './security.mjs';
import {safeReturn} from './social-identity.mjs';
export function passkeyOrigin(hostname){
 try{
  const u=new URL((process.env.PUBLIC_URL||'').replace(/\/$/,''));
  if(u.protocol!=='https:'||u.port||u.origin!==u.href.slice(0,-1))return null;
  // Explicit branded RP; never derive an origin from arbitrary request headers.
  // Preserve configured legacy RP for passkeys already enrolled there.
  if(hostname==='mcp.noetfield.com')return {origin:'https://mcp.noetfield.com',rpID:'mcp.noetfield.com'};
  if(hostname!==undefined&&hostname!==u.hostname)return null;
  return {origin:u.origin,rpID:u.hostname};
 }catch{return null}
}
const random=()=>randomBytes(32).toString('base64url');
const cookieName='mcpf_passkey_flow';
const opts={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:300000};
const fail=(res,code='PASSKEY_VERIFICATION_FAILED')=>res.status(400).json({error:code});
const userHandle=id=>Buffer.from(id.replaceAll('-',''),'hex');
function readCookie(req){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1)||''}
async function save(req,res,kind,challenge,session,back){const flow=random();await q('DELETE FROM passkey_flows WHERE expires_at<now()');await q("INSERT INTO passkey_flows(flow_hash,kind,challenge,account_id,session_hash,return_to,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '5 minutes')",[sha(flow),kind,challenge,session?.account.id||null,session?.sessionHash||null,safeReturn(back)]);res.cookie(cookieName,flow,opts)}
async function consume(req,res,kind){const flow=readCookie(req);res.clearCookie(cookieName,{path:'/'});if(!flow)return null;return (await q('DELETE FROM passkey_flows WHERE flow_hash=$1 AND kind=$2 AND expires_at>now() RETURNING *',[sha(flow),kind])).rows[0]}
function enabled(req,res){const config=passkeyOrigin(req.hostname);if(!config){res.status(503).json({error:'PASSKEY_UNAVAILABLE'});return null}return config}
export function passkeyRouter(){const router=Router();
 router.get('/api/auth/passkeys',requireAuth,async(req,res)=>{const rows=(await q('SELECT credential_id,label,created_at,last_used_at FROM account_passkeys WHERE account_id=$1 ORDER BY created_at',[req.user.id])).rows;res.json({passkeys:rows})});
 router.post('/api/auth/passkeys/register/options',requireAuth,async(req,res)=>{const config=enabled(req,res);if(!config)return;const session=await sessionAccount(req);if(!session)return res.status(401).json({error:'LOGIN_REQUIRED'});const existing=(await q('SELECT credential_id,transports FROM account_passkeys WHERE account_id=$1',[req.user.id])).rows;if(existing.length>=10)return fail(res,'PASSKEY_LIMIT');
 const options=await generateRegistrationOptions({rpName:'MCP Foundry',rpID:config.rpID,userID:userHandle(req.user.id),userName:req.user.email,userDisplayName:req.user.email,attestationType:'none',excludeCredentials:existing.map(x=>({id:x.credential_id,transports:x.transports})),authenticatorSelection:{residentKey:'required',userVerification:'required'}});
 await save(req,res,'register',options.challenge,session,'/account.html');res.set('Cache-Control','no-store');res.json({options})});
 router.post('/api/auth/passkeys/register/verify',requireAuth,async(req,res)=>{const config=enabled(req,res);if(!config)return;try{const flow=await consume(req,res,'register'),session=await sessionAccount(req);if(!flow||!session||flow.account_id!==session.account.id||flow.session_hash!==session.sessionHash)return fail(res,'INVALID_STATE');const result=await verifyRegistrationResponse({response:req.body?.credential,expectedChallenge:flow.challenge,expectedOrigin:config.origin,expectedRPID:config.rpID,requireUserVerification:true});if(!result.verified||!result.registrationInfo)return fail(res);
 const {credential}=result.registrationInfo;const label=typeof req.body?.label==='string'?req.body.label.trim().slice(0,80)||'Passkey':'Passkey';
 await q('INSERT INTO account_passkeys(credential_id,account_id,public_key,counter,transports,label) VALUES($1,$2,$3,$4,$5,$6)',[credential.id,req.user.id,Buffer.from(credential.publicKey),credential.counter,credential.transports||[],label]);res.status(201).json({registered:true})}catch{return fail(res)}});
 router.post('/api/auth/passkeys/login/options',async(req,res)=>{const config=enabled(req,res);if(!config)return;const options=await generateAuthenticationOptions({rpID:config.rpID,userVerification:'required',allowCredentials:[]});await save(req,res,'login',options.challenge,null,req.body?.return_to);res.set('Cache-Control','no-store');res.json({options})});
 router.post('/api/auth/passkeys/login/verify',async(req,res)=>{const config=enabled(req,res);if(!config)return;try{const flow=await consume(req,res,'login');if(!flow)return fail(res,'INVALID_STATE');const response=req.body?.credential;if(typeof response?.id!=='string'||response.id.length>2048)return fail(res);const row=(await q('SELECT * FROM account_passkeys WHERE credential_id=$1',[response.id])).rows[0];if(!row)return fail(res);if(response.response?.userHandle!==userHandle(row.account_id).toString('base64url'))return fail(res);
 const result=await verifyAuthenticationResponse({response,expectedChallenge:flow.challenge,expectedOrigin:config.origin,expectedRPID:config.rpID,credential:{id:row.credential_id,publicKey:new Uint8Array(row.public_key),counter:Number(row.counter),transports:row.transports},requireUserVerification:true});if(!result.verified)return fail(res);
 const db=await pool.connect();let sid;try{await db.query('BEGIN');const updated=await db.query('UPDATE account_passkeys SET counter=$1,last_used_at=now() WHERE credential_id=$2 AND counter=$3',[result.authenticationInfo.newCounter,row.credential_id,row.counter]);if(updated.rowCount!==1)throw Error('CONCURRENT_ASSERTION');sid=token();await db.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '14 days')",[sha(sid),row.account_id]);await db.query('COMMIT')}catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}res.cookie('mcpf_session',sid,{...opts,maxAge:14*86400000});res.json({authenticated:true,return_to:safeReturn(flow.return_to)})}catch{return fail(res)}});
 router.delete('/api/auth/passkeys/:id',requireAuth,async(req,res)=>{const db=await pool.connect();try{await db.query('BEGIN');const account=(await db.query('SELECT password_hash,email_verified_at FROM accounts WHERE id=$1 FOR UPDATE',[req.user.id])).rows[0];const other=(await db.query('SELECT 1 FROM account_passkeys WHERE account_id=$1 AND credential_id<>$2 LIMIT 1',[req.user.id,req.params.id])).rowCount;const linked=(await db.query('SELECT 1 FROM account_identities WHERE account_id=$1 LIMIT 1',[req.user.id])).rowCount;if(!other&&!linked&&account?.password_hash==='SOCIAL_ONLY'&&!(account.email_verified_at&&process.env.FOUNDRY_RESEND_API_KEY&&process.env.FOUNDRY_AUTH_FROM)){await db.query('ROLLBACK');return res.status(409).json({error:'LAST_SIGN_IN_METHOD'})}const result=await db.query('DELETE FROM account_passkeys WHERE account_id=$1 AND credential_id=$2',[req.user.id,req.params.id]);await db.query('COMMIT');res.json({removed:result.rowCount===1})}catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}});
 return router
}
