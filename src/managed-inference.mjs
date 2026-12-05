import {q} from './db.mjs';
export const MANAGED_MODEL='openrouter/free';
export const MANAGED_ENDPOINT='https://openrouter.ai/api/v1/chat/completions';
export const MANAGED_DAILY_TURNS=12;
export const MANAGED_ACCOUNT_DAILY_TURNS=3;
export function managedReady(env=process.env){return typeof env.FOUNDRY_MANAGED_OPENROUTER_KEY==='string'&&env.FOUNDRY_MANAGED_OPENROUTER_KEY.trim().length>=8}
export function managedCredential(env=process.env){if(!managedReady(env))throw Error('MANAGED_INFERENCE_NOT_CONFIGURED');return env.FOUNDRY_MANAGED_OPENROUTER_KEY.trim()}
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
 return {configured,model:MANAGED_MODEL,account_daily_turns:MANAGED_ACCOUNT_DAILY_TURNS,global_daily_turns:MANAGED_DAILY_TURNS,pricing:'free_model_router',provider_execution_verified:recent?.state==='inference_succeeded',observed_state:recent?.state||(configured?'unverified':'not_configured'),observed_at:recent?new Date(recent.at).toISOString():null};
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
