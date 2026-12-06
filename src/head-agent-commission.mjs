// Explicit one-shot commissioning, on the existing Foundry deployment.
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {q} from './db.mjs';
import {token,sha} from './security.mjs';
import {lookupHeadOwner} from './head-agent-owner-lookup.mjs';
const exec=promisify(execFile);
export function commissioningId(owner,run){
 const h=createHash('sha256').update(owner+':'+run).digest('hex');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function commission(){
 const run=process.env.HEAD_AGENT_COMMISSION_RUN_ID;
 if(!/^[-A-Za-z0-9_]{12,60}$/.test(run||''))throw Error('INVALID_RUN_ID');
 const owner=process.env.HEAD_AGENT_OWNER_ID;
 const lookup=await lookupHeadOwner(q,process.env);
 if(lookup.status!=='VERIFIED_GOOGLE_LINK'||lookup.account_id!==owner)throw Error('OWNER_NOT_VERIFIED');
 const commit=process.env.RAILWAY_GIT_COMMIT_SHA;
 // Wait for the exact public deployment before the native client test.
 let ready=false;
 for(let i=0;i<25;i++){try{const res=await fetch('https://mcp.noetfield.com/api/status',{signal:AbortSignal.timeout(5000)});const body=await res.json();if(res.ok&&commit&&body.deployment?.git_sha===commit){ready=true;break}}catch{}await sleep(2000);}
 if(!ready)throw Error('DEPLOYMENT_READBACK_MISMATCH');
 const id=commissioningId(owner,run),secret='fdy_'+token();
 const made=await q("INSERT INTO api_keys(id,owner_id,token_hash,prefix,label,scopes,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes') ON CONFLICT(id) DO NOTHING RETURNING id",[id,owner,sha(secret),secret.slice(0,12),'HEAD-AGENT one-shot commissioning',['head-agent:rehearsal']]);
 if(!made.rowCount){console.log(JSON.stringify({event:'HEAD_AGENT_COMMISSION_ALREADY_ADMITTED',run_id:run}));return;}
 let dir;
 try{
   dir=await mkdtemp(join(tmpdir(),'head-agent-'));
   const args=[fileURLToPath(new URL(run.startsWith('autonomy-')?'./head-agent-autonomy-entry.mjs':'../scripts/live-head-agent.mjs',import.meta.url))];
   const options={cwd:dir,timeout:420000,maxBuffer:250000,env:{PATH:process.env.PATH||'/usr/local/bin:/usr/bin:/bin',NODE_ENV:'production',HEAD_AGENT_FOUNDRY_KEY:secret,HEAD_AGENT_LIVE_REHEARSAL:'YES',HEAD_AGENT_RUN_ID:run}};
   let stdout='',failed=false;
   try{({stdout}=await exec(process.execPath,args,options));}catch(e){stdout=typeof e.stdout==='string'?e.stdout:'';failed=true;}
   // Only forward the harness's structured receipts, never arbitrary child output.
   let receipt;try{receipt=JSON.parse(stdout.trim().split('\n').at(-1));}catch{}
   if(receipt?.run_id===run&&receipt.classification==='LIVE_HEAD_MODEL_ONLY_AUTONOMY'&&/^ha_[a-f0-9]{32}$/.test(receipt.mission_id||'')){
      await q('CREATE TABLE IF NOT EXISTS head_agent_qualification_receipts (mission_id text PRIMARY KEY,owner_id uuid NOT NULL REFERENCES accounts(id),receipt jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now())');
      await q('INSERT INTO head_agent_qualification_receipts(mission_id,owner_id,receipt) VALUES($1,$2,$3::jsonb) ON CONFLICT(mission_id) DO NOTHING',[receipt.mission_id,owner,JSON.stringify(receipt)]);
      console.log(JSON.stringify({event:'HEAD_AGENT_AUTONOMY_RECEIPT',run_id:run,mission_id:receipt.mission_id,result:receipt.result,cycles:receipt.cycles.length}));
   }else if(receipt?.run_id===run&&['LIVE_FABRIC_MODEL_REHEARSAL_NOT_OPERATIONAL','LIVE_REHEARSAL_INCOMPLETE'].includes(receipt.classification))
      console.log(JSON.stringify({event:'HEAD_AGENT_COMMISSION_RECEIPT',commit,child_exit_ok:!failed,receipt}));
   else console.log(JSON.stringify({event:'HEAD_AGENT_COMMISSION_FAILED',run_id:run,reason:'NO_STRUCTURED_RECEIPT'}));
 }finally{
   try{await q("UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND owner_id=$2",[id,owner]);console.log(JSON.stringify({event:'HEAD_AGENT_COMMISSION_CREDENTIAL_REVOKED',run_id:run}));}
   finally{if(dir)await rm(dir,{recursive:true,force:true});}
 }
}
