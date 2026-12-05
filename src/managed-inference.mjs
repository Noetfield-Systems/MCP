import {q} from './db.mjs';
export const MANAGED_MODEL='openrouter/free';
export const MANAGED_ENDPOINT='https://openrouter.ai/api/v1/chat/completions';
export const MANAGED_DAILY_TURNS=12;
export const MANAGED_ACCOUNT_DAILY_TURNS=3;
const keyValue=v=>typeof v==='string'&&v.trim().length>=8?v.trim():null;
export function managedRoutes(env=process.env){
 const routes=[],openrouter=keyValue(env.FOUNDRY_MANAGED_OPENROUTER_KEY),deepseek=keyValue(env.FOUNDRY_MANAGED_DEEPSEEK_KEY),cf=keyValue(env.FOUNDRY_MANAGED_CF_TOKEN);
 if(openrouter)routes.push({provider:'openrouter',endpoint:MANAGED_ENDPOINT,key:openrouter,model:MANAGED_MODEL});
 if(deepseek)routes.push({provider:'deepseek',endpoint:'https://api.deepseek.com/chat/completions',key:deepseek,model:'deepseek-flash'});
 if(cf&&/^[a-f0-9]{32}$/i.test(env.FOUNDRY_MANAGED_CF_ACCOUNT_ID||''))routes.push({provider:'cloudflare',endpoint:'https://api.cloudflare.com/client/v4/accounts/'+env.FOUNDRY_MANAGED_CF_ACCOUNT_ID+'/ai/v1/chat/completions',key:cf,model:'@cf/meta/llama-3.1-8b-instruct-fp8-fast'});
 return routes;
}
export function managedReady(env=process.env){return managedRoutes(env).length>0}
export function managedCredential(env=process.env){const route=managedRoutes(env)[0];if(!route)throw Error('MANAGED_INFERENCE_NOT_CONFIGURED');return route.key}
export function createManagedTransport(env=process.env,request=fetch){
 const routes=managedRoutes(env);if(!routes.length)throw Error('MANAGED_INFERENCE_NOT_CONFIGURED');
 let index=0,locked=false;
 return {get provider(){return routes[index].provider},get model(){return routes[index].model},async request(_url,init){
  const body=JSON.parse(init.body);
  for(;;){
   const route=routes[index],headers=new Headers(init.headers);headers.set('Authorization','Bearer '+route.key);
   const payload={...body,model:route.model};if(route.provider==='deepseek')payload.thinking={type:'disabled'};
   const response=await request(route.endpoint,{...init,headers,redirect:'error',body:JSON.stringify(payload)});
   if(!locked&&[401,403,402].includes(response.status)&&index+1<routes.length){await response.body?.cancel();index++;continue}
   if(response.ok)locked=true;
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
export async function initManagedInference(){await q(`CREATE TABLE IF NOT EXISTS chat_managed_daily (
 day date PRIMARY KEY, turns integer NOT NULL DEFAULT 0, owners jsonb NOT NULL DEFAULT '{}'::jsonb
 );`)}
// Reserve all potential requests before inference. No refund on error: a failed upstream call may consume quota.
export async function reserveManagedTurn(owner,query=q){
 const result=await query(`INSERT INTO chat_managed_daily(day,turns,owners) VALUES ((now() AT TIME ZONE 'UTC')::date,1,jsonb_build_object($1::text,1))
 ON CONFLICT(day) DO UPDATE SET turns=chat_managed_daily.turns+1,
 owners=jsonb_set(chat_managed_daily.owners,ARRAY[$1::text],to_jsonb(COALESCE((chat_managed_daily.owners->>$1::text)::integer,0)+1),true)
 WHERE chat_managed_daily.turns<$2 AND COALESCE((chat_managed_daily.owners->>$1::text)::integer,0)<$3
 RETURNING turns`,[owner,MANAGED_DAILY_TURNS,MANAGED_ACCOUNT_DAILY_TURNS]);
 if(!result.rowCount)throw Error('MANAGED_DAILY_LIMIT');
}
export function managedContextAllowed(messages){return JSON.stringify(messages).length<=48000}
