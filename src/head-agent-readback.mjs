// Explicit read-only evidence recovery from the incumbent Fabric owner.
import {q} from './db.mjs';
import {lookupHeadOwner} from './head-agent-owner-lookup.mjs';
import {summarize} from '../scripts/head-agent-receipt.mjs';
const origin='https://noetfield-agent-fabric-staging-staging.up.railway.app';
export async function readback(){
 const owner=process.env.HEAD_AGENT_OWNER_ID;
 const mid=process.env.HEAD_AGENT_READBACK_MISSION_ID;
 if(!/^ha_[a-f0-9]{32}$/.test(mid||''))throw Error('INVALID_MISSION');
 const lookup=await lookupHeadOwner(q,process.env);
 if(lookup.status!=='VERIFIED_GOOGLE_LINK'||lookup.account_id!==owner)throw Error('OWNER_NOT_VERIFIED');
 const key=process.env.HEAD_AGENT_BRIDGE_KEY;
 if(!key||key.length<32)throw Error('BRIDGE_NOT_CONFIGURED');
 const res=await fetch(origin+'/api/head-agent/v1/missions/'+mid,{headers:{Authorization:'Bearer '+key,'X-Head-Owner':owner},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('NATIVE_READBACK_HTTP_'+res.status);
 const state=await res.json();
 if(state.mission_id!==mid)throw Error('MISSION_MISMATCH');
 const started=state.sessions.map(s=>({session_id:s.id,agent_id:s.agent_id,job_id:s.turns.find(t=>t.revision===0)?.job_id}));
 const followed=state.sessions.map(s=>({session_id:s.id,agent_id:s.agent_id,job_id:s.turns.find(t=>t.revision===1)?.job_id}));
 const evidence=summarize(state,started,followed);
 const receipt={classification:'LIVE_NATIVE_READBACK_MODEL_ONLY',mission_id:mid,observed_at:new Date().toISOString(),evidence,independent_verification:false,operational_acceptance:false,provider_session_ids_verified:false,autonomous_continuation:false};
 // Existing Foundry database stores only the sanitized qualification receipt.
 // No task outputs, secrets, duplicate mission state, or new runtime.
 await q('CREATE TABLE IF NOT EXISTS head_agent_qualification_receipts (mission_id text PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id),receipt jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now())');
 await q('INSERT INTO head_agent_qualification_receipts(mission_id,owner_id,receipt) VALUES($1,$2,$3::jsonb) ON CONFLICT(mission_id) DO NOTHING',[mid,owner,JSON.stringify(receipt)]);
 console.log(JSON.stringify({event:'HEAD_AGENT_READBACK_PERSISTED',mission_id:mid,all_three_overlap:evidence.all_three_overlap}));
}
