import {q} from './db.mjs';
import {createPublicKey,verify as verifySignature} from 'node:crypto';
export const MANAGED_MODEL='openrouter/free';
export const MANAGED_ENDPOINT='https://openrouter.ai/api/v1/chat/completions';
export const MANAGED_DAILY_TURNS=12;
export const MANAGED_ACCOUNT_DAILY_TURNS=3;
export const MANAGED_ACCEPTANCE_DAILY_TURNS=32;
const keyValue=v=>typeof v==='string'&&v.trim().length>=8?v.trim():null;
export function managedRoutes(env=process.env){
 const routes=[],openrouter=keyValue(env.FOUNDRY_MANAGED_OPENROUTER_KEY),deepseek=keyValue(env.FOUNDRY_MANAGED_DEEPSEEK_KEY),cf=keyValue(env.FOUNDRY_MANAGED_CF_TOKEN);
 const fabric=keyValue(env.FOUNDRY_FABRIC_INFERENCE_TOKEN);
 if(fabric)routes.push({provider:'fabric',endpoint:'https://noetfield-agent-fabric-staging-staging.up.railway.app/api/internal/v1/foundry/chat/completions',key:fabric,model:MANAGED_MODEL});
 if(openrouter)routes.push({provider:'openrouter',endpoint:MANAGED_ENDPOINT,key:openrouter,model:MANAGED_MODEL});
 if(deepseek)routes.push({provider:'deepseek',endpoint:'https://api.deepseek.com/chat/completions',key:deepseek,model:'deepseek-flash'});
 if(cf&&/^[a-f0-9]{32}$/i.test(env.FOUNDRY_MANAGED_CF_ACCOUNT_ID||''))routes.push({provider:'cloudflare',endpoint:'https://api.cloudflare.com/client/v4/accounts/'+env.FOUNDRY_MANAGED_CF_ACCOUNT_ID+'/ai/v1/chat/completions',key:cf,model:'@cf/meta/llama-3.1-8b-instruct-fp8-fast'});
 return routes;
}
export function managedReady(env=process.env){return managedRoutes(env).length>0}
export function managedCredential(env=process.env){const route=managedRoutes(env)[0];if(!route)throw Error('MANAGED_INFERENCE_NOT_CONFIGURED');return route.key}
export function createManagedTransport(env=process.env,request=fetch,lane='customer'){
 const configured=managedRoutes(env);
 // Expanded acceptance capacity is available exclusively on the existing
 // budget-metered Fabric lane. Direct routes keep their original allowance.
 const routes=lane==='acceptance'&&configured[0]?.provider==='fabric'?[configured[0]]:configured;
 if(!routes.length)throw Error('MANAGED_INFERENCE_NOT_CONFIGURED');
 let index=0,locked=false,observedProvider=null,observedModel=null;
 return {get provider(){return observedProvider||routes[index].provider},get model(){return observedModel||routes[index].model},async request(_url,init){
  const body=JSON.parse(init.body);
  for(;;){
   const route=routes[index],headers=new Headers(init.headers);headers.set('Authorization','Bearer '+route.key);
   if(route.provider==='fabric')headers.set('X-Foundry-Workload',lane);
   const payload={...body,model:route.model};if(route.provider==='deepseek')payload.thinking={type:'disabled'};
   const response=await request(route.endpoint,{...init,headers,redirect:'error',body:JSON.stringify(payload)});
   // A direct provider's explicit 429 may use a separately configured route.
   // Fabric 429 can be an internal quota or a downstream shared-provider limit;
   // never evade it. An accepted/streaming request remains sticky.
   if(!locked&&([401,403,402].includes(response.status)||(response.status===429&&route.provider!=='fabric'))&&index+1<routes.length){await response.body?.cancel();index++;continue}
   if(response.ok){locked=true;if(route.provider==='fabric'){const p=response.headers.get('X-Foundry-Actual-Provider'),m=response.headers.get('X-Foundry-Actual-Model');if(['cloudflare','deepseek'].includes(p))observedProvider=p;if(m&&m.length<=200)observedModel=m;}}
   return response;
  }
 }};
}
// Process-local observation of the configured provider only. No keys, account
// information or model output are exposed. Configuration is not execution proof.
let observation=null;
export function observeManagedProvider(state,now=Date.now()){
 if(!['authorization_failed','rate_limited','provider_error','inference_succeeded'].includes(state))throw Error('INVALID_MANAGED_OBSERVATION');
 observation={state,at:now};
}
export function managedStatus(env=process.env,now=Date.now()){
 const configured=managedReady(env);
 const recent=configured&&observation&&now-observation.at>=0&&now-observation.at<300000?observation:null;
 return {configured,model:MANAGED_MODEL,account_daily_turns:MANAGED_ACCOUNT_DAILY_TURNS,global_daily_turns:MANAGED_DAILY_TURNS,pricing:managedRoutes(env).some(r=>r.provider!=='openrouter')?'company_funded_bounded':'free_model_router',configured_providers:managedRoutes(env).map(r=>r.provider),provider_execution_verified:recent?.state==='inference_succeeded',observed_state:recent?.state||(configured?'unverified':'not_configured'),observed_at:recent?new Date(recent.at).toISOString():null};
}
export function classifyManagedProviderStatus(status){
 return status===401||status===403?'authorization_failed':status===429?'rate_limited':'provider_error';
}
// Only the exact first-party GitHub Actions workflow and synthetic account may
// consume the acceptance allowance. The public fixture email alone is not identity.
const ISSUER='https://token.actions.githubusercontent.com';
const WORKFLOW='Noetfield-Systems/MCP/.github/workflows/live-acceptance.yml@refs/heads/main';
const AUDIENCE='foundry-native-acceptance-v1';
let jwks=null,jwksUntil=0;
export function acceptanceClaims(claims,email,now=Math.floor(Date.now()/1000)){
 return /^conformance-[a-f0-9-]{36}@foundry\.invalid$/i.test(email||'')&&claims?.iss===ISSUER&&claims.aud===AUDIENCE&&claims.repository==='Noetfield-Systems/MCP'&&String(claims.repository_id)==='1462175397'&&claims.ref==='refs/heads/main'&&claims.workflow_ref===WORKFLOW&&['push','workflow_dispatch'].includes(claims.event_name)&&Number.isInteger(claims.exp)&&Number.isInteger(claims.iat)&&claims.exp>now&&claims.iat<=now+15&&claims.iat>=now-600&&claims.exp<=now+600&&(!claims.nbf||claims.nbf<=now+15);
}
export async function managedLane(req,request=fetch,now=Date.now()){
 const token=req.get('X-Foundry-Acceptance-OIDC');
 if(!token)return 'customer';
 try{
  if(token.length>10000)throw Error();
  const parts=token.split('.');if(parts.length!==3)throw Error();
  const head=JSON.parse(Buffer.from(parts[0],'base64url')),claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  if(head.alg!=='RS256'||typeof head.kid!=='string'||!acceptanceClaims(claims,req.user?.email,Math.floor(now/1000)))throw Error();
  if(!jwks||jwksUntil<now||!jwks.some(k=>k.kid===head.kid)){const r=await request(ISSUER+'/.well-known/jwks',{redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error();jwks=(await r.json()).keys;jwksUntil=now+300000}
  const key=jwks.find(k=>k.kid===head.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));if(!key||!verifySignature('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw Error();
  return 'acceptance';
 }catch{throw Error('ACCEPTANCE_IDENTITY_INVALID')}
}
export async function initManagedInference(){
 // Retain the mixed historical allowance. Fresh Fabric capacity has its own
 // customer budget; fixture calls never consume either customer allowance.
 for(const table of ['chat_managed_daily','chat_managed_fabric_daily','chat_managed_acceptance_daily'])await q(`CREATE TABLE IF NOT EXISTS ${table} (day date PRIMARY KEY, turns integer NOT NULL DEFAULT 0, owners jsonb NOT NULL DEFAULT '{}'::jsonb);`);
}
function quotaPolicy(lane,fabric){
 if(!['customer','acceptance'].includes(lane))throw Error('INVALID_MANAGED_LANE');
 return {table:lane==='acceptance'?'chat_managed_acceptance_daily':fabric?'chat_managed_fabric_daily':'chat_managed_daily',globalLimit:lane==='acceptance'?(fabric?MANAGED_ACCEPTANCE_DAILY_TURNS:4):MANAGED_DAILY_TURNS,ownerLimit:lane==='acceptance'?1:MANAGED_ACCOUNT_DAILY_TURNS};
}
// Read-only advisory snapshot; admission remains atomic in reserveManagedTurn.
export async function managedQuota(owner,query=q,lane='customer',fabric=false,now=Date.now()){
 const {table,globalLimit,ownerLimit}=quotaPolicy(lane,fabric);
 const {rows}=await query(`SELECT COALESCE(turns,0)::int AS turns, COALESCE((owners->>$1::text)::integer,0) AS owner_turns, ((date_trunc('day',now() AT TIME ZONE 'UTC')+interval '1 day') AT TIME ZONE 'UTC') AS resets_at FROM (SELECT 1) AS anchor LEFT JOIN ${table} ON day=(now() AT TIME ZONE 'UTC')::date`,[owner]);
 const row=rows[0];if(!row)throw Error('MANAGED_QUOTA_UNAVAILABLE');
 const accountRemaining=Math.max(0,ownerLimit-row.owner_turns),poolRemaining=Math.max(0,globalLimit-row.turns);
 const reset=new Date(row.resets_at);
 return {remaining:Math.min(accountRemaining,poolRemaining),account_remaining:accountRemaining,account_limit:ownerLimit,reason:accountRemaining===0?'account_limit':poolRemaining===0?'shared_capacity':null,resets_at:reset.toISOString(),retry_after_seconds:Math.max(1,Math.ceil((reset.getTime()-now)/1000))};
}
export async function managedLimitResponse(res,owner,lane='customer',fabric=false){
 const quota=await managedQuota(owner,undefined,lane,fabric).catch(()=>null);
 if(quota)res.set('Retry-After',String(quota.retry_after_seconds));
 return res.status(429).json({error:'MANAGED_DAILY_LIMIT',quota});
}
export async function reserveManagedTurn(owner,query=q,lane='customer',fabric=false){
 const {table,globalLimit,ownerLimit}=quotaPolicy(lane,fabric);
 const result=await query(`INSERT INTO ${table}(day,turns,owners) VALUES ((now() AT TIME ZONE 'UTC')::date,1,jsonb_build_object($1::text,1))
 ON CONFLICT(day) DO UPDATE SET turns=${table}.turns+1,
 owners=jsonb_set(${table}.owners,ARRAY[$1::text],to_jsonb(COALESCE((${table}.owners->>$1::text)::integer,0)+1),true)
 WHERE ${table}.turns<$2 AND COALESCE((${table}.owners->>$1::text)::integer,0)<$3
 RETURNING turns`,[owner,globalLimit,ownerLimit]);
 if(!result.rowCount)throw Error('MANAGED_DAILY_LIMIT');
}
export function managedContextAllowed(messages){return JSON.stringify(messages).length<=48000}
