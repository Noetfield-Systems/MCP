import { createHash, createPublicKey, verify } from 'node:crypto';

const HASH=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_.:-]{1,128}$/;
const NAME=/^[a-z_][a-z0-9_]{0,62}$/;
const REQUIRED=['accounts','api_keys','inbound_oauth_clients','inbound_oauth_consents','oauth_connections','server_oauth_bindings','server_upstream_keys','servers','tools','sessions'];
const CREDS=['account_passwords','api_keys','inbound_oauth','outbound_oauth','server_upstream_keys','encryption_key_challenge'];
const fail=reason=>({status:'HOLD',reason,cutoverAuthorized:false,writeEnabled:false});
const canonical=value=>{
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isSafeInteger(value))return String(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&Object.getPrototypeOf(value)===Object.prototype)return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 throw Error('INVALID_CANONICAL_EVIDENCE');
};
const digest=value=>createHash('sha256').update(canonical(value)).digest('hex');
const timestamp=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)?Date.parse(value):NaN;
const matches=(a,b)=>canonical(a)===canonical(b);
const exact=(a,keys)=>a&&Object.getPrototypeOf(a)===Object.prototype&&matches(Object.keys(a).sort(),[...keys].sort());
const validId=id=>typeof id==='string'&&ID.test(id);
const validHash=h=>typeof h==='string'&&HASH.test(h);
const validCount=n=>Number.isSafeInteger(n)&&n>=0;

// Never expose connection strings, error messages, SQL or provider-specific metadata.
// Classification is terminal for this boot attempt, not permission to wake/retry.
export function classifyFoundryDatabaseStartup(error){
 const code=typeof error?.code==='string'?error.code:'';
 const message=typeof error?.message==='string'?error.message:'';
 const quota=code==='53000'||/your account or project has exceeded the quota/i.test(message);
 return {ready:false,status:quota?'DATABASE_QUOTA_BLOCKED':/^(28P01|28000)$/.test(code)?'DATABASE_AUTH_BLOCKED':/^(ETIMEDOUT|ECONNREFUSED|ENOTFOUND|08001|08006)$/.test(code)?'DATABASE_UNREACHABLE':'DATABASE_STARTUP_FAILED',retry:false,allowEmptyFallback:false};
}
function validInventory(x){
 if(!exact(x,['tables','sequences','credentials']))return false;
 if(!Array.isArray(x.tables)||!Array.isArray(x.sequences)||!exact(x.credentials,CREDS))return false;
 const names=(a)=>a.map(v=>v.name);
 if(!x.tables.every(t=>exact(t,['name','rows','sha256'])&&NAME.test(t.name)&&validCount(t.rows)&&validHash(t.sha256)))return false;
 if(!x.sequences.every(s=>exact(s,['name','value','isCalled'])&&NAME.test(s.name)&&typeof s.value==='string'&&/^-?\d{1,20}$/.test(s.value)&&typeof s.isCalled==='boolean'))return false;
 for(const a of [x.tables,x.sequences])if(new Set(names(a)).size!==a.length||!matches(names(a),[...names(a)].sort()))return false;
 return REQUIRED.every(t=>names(x.tables).includes(t))&&CREDS.every(k=>validHash(x.credentials[k]));
}
function authenticated(envelope,expectedKey,kind){
 if(!exact(envelope,['payload','signature'])||!exact(expectedKey,['id','publicKey'])||!validId(expectedKey.id))return null;
 const p=envelope.payload;
 if(p?.schema!=='foundry.recovery.evidence.v1'||p?.kind!==kind||p?.keyId!==expectedKey.id||typeof envelope.signature!=='string'||! /^[A-Za-z0-9_-]{86}$/.test(envelope.signature))return null;
 const key=createPublicKey(expectedKey.publicKey);
 if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(canonical(p)),key,Buffer.from(envelope.signature,'base64url')))return null;
 return p;
}
// Offline qualification only: inputs must be issued by exact, separately configured trusted owner
// read/restore authorities. No DB connection, write, fallback, provisioning or transfer is performed.
// This does NOT replace protected owner release authorization or the actual single-writer handoff.
export function qualifyFoundryRecovery({source,archive,restore,policy,now=Date.now()}={}){
 try{
  if(!exact(policy,['ownerId','sourceDatabaseId','targetDatabaseId','targetKind','archiveBucket','sourceKey','archiveKey','restoreKey','latestKnownAt','minimumTables','minimumRows','maxEvidenceAgeMs','fenceId','challengeId'])||
   ![policy.ownerId,policy.sourceDatabaseId,policy.targetDatabaseId,policy.fenceId,policy.challengeId].every(validId)||
   policy.sourceDatabaseId===policy.targetDatabaseId||!['existing-cloudflare-postgresql','existing-supabase-postgresql'].includes(policy.targetKind)||
   policy.archiveBucket!=='mcp-foundry-private-archive'||!validCount(policy.minimumTables)||policy.minimumTables<59||!validCount(policy.minimumRows)||policy.minimumRows<718||
   !Number.isSafeInteger(policy.maxEvidenceAgeMs)||policy.maxEvidenceAgeMs<=0||policy.maxEvidenceAgeMs>3600000||!Number.isFinite(timestamp(policy.latestKnownAt))||
   timestamp(policy.latestKnownAt)<Date.parse('2026-12-05T00:00:00Z')||!Number.isFinite(now))return fail('OWNER_POLICY_UNCOMMISSIONED');
  const keys=[policy.sourceKey,policy.archiveKey,policy.restoreKey];
  if(new Set(keys.map(k=>k?.id)).size!==3||new Set(keys.map(k=>createPublicKey(k.publicKey).export({type:'spki',format:'der'}).toString('hex'))).size!==3)return fail('INDEPENDENT_AUTHORITIES_REQUIRED');
  const s=authenticated(source,policy.sourceKey,'source-fenced');
  const a=authenticated(archive,policy.archiveKey,'archive-complete');
  const r=authenticated(restore,policy.restoreKey,'restore-readback');
  if(!s||!a||!r)return fail('SIGNED_EVIDENCE_REQUIRED');
  const base=['schema','kind','keyId','ownerId','sourceDatabaseId','fenceId','challengeId','observedAt'];
  if(!exact(s,[...base,'writerFenced','writerCount','sourceWatermark','inventory'])||!exact(a,[...base,'archiveBucket','archivePrefix','archiveSha256','archiveBytes','sourceEvidenceSha256','sourceWatermark','inventory'])||!exact(r,[...base,'targetDatabaseId','targetKind','targetIsolated','targetWriterCount','archiveEvidenceSha256','archiveSha256','sourceWatermark','inventory']))return fail('EVIDENCE_SCHEMA_MISMATCH');
  if([s,a,r].some(p=>p.ownerId!==policy.ownerId||p.sourceDatabaseId!==policy.sourceDatabaseId||p.fenceId!==policy.fenceId||p.challengeId!==policy.challengeId))return fail('OWNER_OR_FENCE_MISMATCH');
  const times=[s,a,r].map(p=>timestamp(p.observedAt));
  if(times.some(t=>!Number.isFinite(t)||t>now||t<timestamp(policy.latestKnownAt)||now-t>policy.maxEvidenceAgeMs)||times[0]>times[1]||times[1]>times[2])return fail('STALE_OR_UNORDERED_EVIDENCE');
  if(s.writerFenced!==true||s.writerCount!==0||r.targetIsolated!==true||r.targetWriterCount!==0)return fail('SINGLE_WRITER_FENCE_REQUIRED');
  if(r.targetDatabaseId!==policy.targetDatabaseId||r.targetKind!==policy.targetKind||a.archiveBucket!==policy.archiveBucket||
   !/^[-A-Za-z0-9_.]+\/$/.test(a.archivePrefix)||!validHash(a.archiveSha256)||!validCount(a.archiveBytes)||a.archiveBytes<2048||
   !validId(s.sourceWatermark)||a.sourceWatermark!==s.sourceWatermark||r.sourceWatermark!==s.sourceWatermark||
   a.sourceEvidenceSha256!==digest(s)||r.archiveEvidenceSha256!==digest(a)||r.archiveSha256!==a.archiveSha256)return fail('ARCHIVE_TARGET_BINDING_MISMATCH');
  if(![s,a,r].every(p=>validInventory(p.inventory)))return fail('INCOMPLETE_INVENTORY');
  const total=s.inventory.tables.reduce((n,t)=>n+t.rows,0);
  if(!Number.isSafeInteger(total)||s.inventory.tables.length<policy.minimumTables||total<policy.minimumRows)return fail('BELOW_KNOWN_HISTORICAL_FLOOR');
  if(!matches(s.inventory,a.inventory)||!matches(s.inventory,r.inventory))return fail('ROW_SEQUENCE_CREDENTIAL_PARITY_MISMATCH');
  return {status:'OFFLINE_EVIDENCE_QUALIFIED',evidenceSha256:digest({source:s,archive:a,restore:r}),tables:s.inventory.tables.length,rows:total,sequences:s.inventory.sequences.length,cutoverAuthorized:false,writeEnabled:false};
 }catch{return fail('INVALID_OR_UNCOMMISSIONED_EVIDENCE');}
}
