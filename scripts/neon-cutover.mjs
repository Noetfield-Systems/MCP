import {startupStep} from '../src/startup-diagnostics.mjs';
// CF349: migrate the existing private Foundry DB from inside its own service.
import pg from 'pg';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {Client}=pg;
const mark='cf349-foundry-20261205';
const allowed=new Set(["account_identities","account_passkeys","accounts","activation_events","api_keys","billing_events","chat_agent_versions","chat_agents","chat_conversations","chat_project_documents","chat_projects","chat_provider_connections","external_mcp_sources","foundry_organization_assets","foundry_organization_invites","foundry_organization_members","foundry_organizations","google_agent_connections","google_agent_feedback","google_agent_flows","google_agent_receipts","growth_links","growth_referrals","identity_email_limits","identity_email_tokens","identity_flows","inbound_oauth_clients","inbound_oauth_codes","inbound_oauth_consents","integration_contract_baselines","integration_test_receipts","judgeme_connections","judgeme_oauth_flows","managed_write_receipts","marketplace_listings","native_workflow_runs","native_workflow_triggers","native_workflows","oauth_connections","oauth_flows","openapi_spec_baselines","opportunity_applications","passkey_flows","pilot_leads","pilot_orders","prospect_accounts","server_invitations","server_members","server_oauth_bindings","server_revisions","server_upstream_keys","servers","sessions","tool_events","tools"]);
// The original bootstrap catalog evolves across product modules.
async function sourceTableNames(dir){
 for(const item of await readdir(dir,{withFileTypes:true})){
  const p=join(dir,item.name);
  if(item.isDirectory())await sourceTableNames(p);
  else if(item.isFile()&&item.name.endsWith('.mjs')){
   const body=await readFile(p,'utf8');
   for(const match of body.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi))allowed.add(match[1].toLowerCase());
  }
 }
}
// These three tables are created by the dynamic quota loop in src/managed-inference.mjs.
for(const name of ['chat_managed_daily','chat_managed_fabric_daily','chat_managed_acceptance_daily'])allowed.add(name);
const qi=s=>'"'+s.replaceAll('"','""')+'"';
const say=m=>console.log('FOUNDRY_CUTOVER '+m);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const tableSQL="SELECT n.nspname AS s,c.relname AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema','_noetfield_cutover') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' ORDER BY 1,2";
const qname=t=>qi(t.s)+'.'+qi(t.n);
const rows=async(c,sql,args=[])=> (await c.query(sql,args)).rows;
const connect=async(url)=>{const c=new Client({connectionString:url,connectionTimeoutMillis:12000,query_timeout:120000});await c.connect();return c;};
const dsnEnv=uri=>{const u=new URL(uri);return {...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:decodeURIComponent(u.pathname.slice(1)),PGSSLMODE:u.searchParams.get('sslmode')||'prefer',PGSSLROOTCERT:'/etc/ssl/certs/ca-certificates.crt',PGCONNECT_TIMEOUT:'15',PGOPTIONS:'-c timezone=UTC'}};
function cmd(exe,args,env,output=false){
 return new Promise((resolve,reject)=>{
  const p=spawn(exe,args,{env,stdio:['ignore',output?'pipe':'ignore','pipe']});
  let text='',err='';
  if(output)p.stdout.on('data',b=>{text+=b;if(text.length>8000000)p.kill()});
  p.stderr.on('data',b=>{err=(err+b.toString()).slice(-24000)});
  const timer=setTimeout(()=>p.kill('SIGKILL'),120000);
  p.on('error',e=>{clearTimeout(timer);reject(Error(exe+'_spawn_'+e.code))});
  p.on('close',code=>{
   clearTimeout(timer);
   if(code===0)return resolve(text);
   const categories=[
    ['permission_denied',/permission denied|must be superuser|not owner/i],
    ['duplicate_object',/already exists|duplicate key/i],
    ['unsupported_setting',/unrecognized configuration parameter|invalid value for parameter/i],
    ['unsupported_version',/unsupported version|server version mismatch/i],
    ['missing_extension',/extension .* is not available|could not open extension control/i],
    ['missing_object',/does not exist|undefined object/i],
    ['invalid_sql',/syntax error/i],
    ['connection',/connection refused|could not connect|timeout expired|connection reset|server closed the connection/i],
    ['tls',/certificate|SSL error/i],
    ['constraint',/violates .*constraint/i],
    ['read_only',/read.only transaction/i]
   ].filter(([,re])=>re.test(err)).map(([name])=>name);
   const param=err.match(/unrecognized configuration parameter "([a-z_]{1,50})"/i)?.[1];
   say('TOOL_FAILURE '+exe+' exit='+code+' categories='+categories.join(',')+(param?' parameter='+param:''));
   reject(Error(exe+'_exit_'+code));
  });
 });
}
async function marker(c){
 const [m]=await rows(c,"SELECT to_regclass('_noetfield_cutover.foundry_receipt') IS NOT NULL AS present");
 return m.present&&(await rows(c,"SELECT EXISTS(SELECT 1 FROM _noetfield_cutover.foundry_receipt WHERE marker=$1) AS present",[mark]))[0].present;
}
async function fingerprint(c,t){
 const q=qname(t);
 return (await rows(c,"SELECT count(*)::text AS n,md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY md5(to_jsonb(x)::text) COLLATE \"C\"),'')) AS fp FROM "+q+' x'))[0];
}
async function main(){
 if(process.env.FOUNDRY_NEON_CUTOVER!=='1')return;
 if(process.env.RAILWAY_PROJECT_ID!=='94ade24c-9b24-4d8d-a443-9ddc5bf6ef54'||process.env.RAILWAY_SERVICE_ID!=='75be8cbb-6f24-4302-acf4-f224289c05f0')throw Error('service scope');
 const source=process.env.DATABASE_URL,target=process.env.FOUNDRY_NEON_TARGET_URL;
 const u=new URL(target);
 if(u.hostname!=='ep-soft-dust-bfswvha1.c-5.us-west-2.aws.neon.tech'||u.pathname!=='/foundry'||u.username!=='foundry_owner')throw Error('target identity');
 let a,b,maintenance,dir,phase='preflight',fenced=false,authorityAttempt=false,dbName,tx=false,alreadyFenced=false;
 try{
  phase='target_connect';
  b=await connect(target);
  phase='libpq_target_tls_preflight';
  await cmd('psql',['--no-psqlrc','--no-align','--tuples-only','--set=ON_ERROR_STOP=1','--command=SELECT 1'],dsnEnv(target));
  phase='target_authority';
  if(await marker(b)){process.env.DATABASE_URL=target;say('NEON_ALREADY_AUTHORITATIVE');return}
  phase='source_identity';
  if(!new URL(source).hostname.endsWith('.railway.internal'))throw Error('source not Railway private');
  phase='source_connect';
  a=await connect(source);
  phase='source_fence_state';
  const [info]=await rows(a,"SELECT current_database() AS db,current_setting('default_transaction_read_only') AS ro,current_setting('noetfield.foundry_cutover',true) AS m");
  dbName=qi(info.db);alreadyFenced=info.m===mark;
  if((info.ro==='on'&&!alreadyFenced)||(info.m&&info.m!==mark))throw Error('unrelated source fence');
  if(alreadyFenced){fenced=true;await a.query('SET default_transaction_read_only=off')}
  phase='source_catalog';
  await sourceTableNames(new URL('../src',import.meta.url).pathname);
  const tables=await rows(a,tableSQL);
  const extras=tables.filter(t=>t.s!=='public'||!allowed.has(t.n));
  const safeName=x=>/^[a-z_][a-z0-9_]{0,62}$/.test(x)?x:'[nonstandard]';
  if(extras.length)say('UNEXPECTED_TABLES '+extras.map(t=>safeName(t.s)+'.'+safeName(t.n)).join(','));
  say('SOURCE_DATABASE '+safeName(info.db));
  say('SOURCE_CATALOG tables='+tables.length+' source_defined='+allowed.size+' unexpected='+extras.length+' required_present='+['accounts','servers','tools','native_workflows'].every(n=>tables.some(t=>t.n===n)));
  if(tables.length<40||tables.some(t=>t.s!=='public'||!allowed.has(t.n))||!['accounts','servers','tools','native_workflows'].every(n=>tables.some(t=>t.n===n)))throw Error('source table scope mismatch');
  phase='destination_empty';
  if((await rows(b,tableSQL)).length)throw Error('target must be empty or already authoritative');
  phase='source_grants';
  const [acl]=await rows(a,"SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(c.relacl) x WHERE n.nspname='public' AND c.relkind IN ('r','p','S','v','m') AND x.grantee<>c.relowner");
  say('SOURCE_NONOWNER_GRANTS '+acl.n);
  if(acl.n)throw Error('non-owner object grants require exact role mapping');
  await b.query("SET TIME ZONE 'UTC'");await a.query("SET TIME ZONE 'UTC'");
  // During Railway's overlap-zero promotion, keep health responsive while the prior writer shuts down.
  phase='drain';
  maintenance=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');if(req.url==='/healthz'){res.statusCode=200;res.end('{"ok":true,"status":"temporary_database_cutover"}')}else{res.statusCode=503;res.setHeader('Retry-After','5');res.end('{"error":"TEMPORARY_DATABASE_CUTOVER"}')}});
  await new Promise((ok,fail)=>{maintenance.once('error',fail);maintenance.listen(Number(process.env.PORT||3000),'0.0.0.0',ok)});
  let zero=0;for(let i=0;i<65;i++){
   const [n]=await rows(a,"SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()");
   zero=n.n===0?zero+1:0;if(zero>=4)break;await sleep(1000);
  }if(zero<4)throw Error('source writers not drained');
  say('SOURCE_DRAINED');
  phase='dump';
  await a.query('BEGIN ISOLATION LEVEL REPEATABLE READ');tx=true;
  await a.query("SET LOCAL lock_timeout='8s'");
  await a.query('LOCK TABLE '+tables.map(qname).join(',')+' IN SHARE ROW EXCLUSIVE MODE');
  const [snap]=await rows(a,'SELECT pg_export_snapshot() AS id');
  dir=await mkdtemp(join(tmpdir(),'foundry-private-'));
  const dump=join(dir,'db.dump'),list=join(dir,'restore.list');
  await cmd('pg_dump',['--format=custom','--no-owner','--no-acl','--schema=public','--snapshot='+snap.id,'--file='+dump],dsnEnv(source));
  const toc=await cmd('pg_restore',['--list',dump],process.env,true);
  const filtered=toc.split('\n').filter(l=>!/\bSCHEMA - public\b|\bCOMMENT - SCHEMA public\b/.test(l)).join('\n');
  await writeFile(list,filtered,{mode:0o600});
  phase='restore';
  const [sourceVersion]=await rows(a,'SHOW server_version_num');
  const [targetVersion]=await rows(b,'SHOW server_version_num');
  say('POSTGRES_VERSIONS source='+sourceVersion.server_version_num+' target='+targetVersion.server_version_num);
  await cmd('pg_restore',['--exit-on-error','--single-transaction','--no-owner','--no-acl','--use-list='+list,'--dbname='+u.pathname.slice(1),dump],dsnEnv(target));
  phase='verify';
  if(JSON.stringify(await rows(b,tableSQL))!==JSON.stringify(tables))throw Error('table catalog mismatch');
  const shape="SELECT attname,format_type(atttypid,atttypmod) AS typ,attnotnull,attidentity::text AS identity,attgenerated::text AS generated FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum";
  let total=0;
  for(const t of tables){const q=qname(t),x=await fingerprint(a,t),y=await fingerprint(b,t);
   if(JSON.stringify(x)!==JSON.stringify(y)||JSON.stringify(await rows(a,shape,[q]))!==JSON.stringify(await rows(b,shape,[q])))throw Error('table parity mismatch');
   total+=Number(x.n);
  }
  const seqSQL="SELECT schemaname,sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY 1,2";
  const seq=await rows(a,seqSQL);if(JSON.stringify(seq)!==JSON.stringify(await rows(b,seqSQL)))throw Error('sequence catalog mismatch');
  for(const s of seq){const q=qi(s.schemaname)+'.'+qi(s.sequencename);if(JSON.stringify(await rows(a,'SELECT last_value::text,is_called FROM '+q))!==JSON.stringify(await rows(b,'SELECT last_value::text,is_called FROM '+q)))throw Error('sequence parity mismatch')}
  const [other]=await rows(a,"SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()");
  if(other.n)throw Error('source writer reappeared');
  phase='fence';
  await a.query('ALTER DATABASE '+dbName+' SET default_transaction_read_only TO on');
  await a.query('ALTER DATABASE '+dbName+" SET noetfield.foundry_cutover TO '"+mark+"'");
  await a.query('COMMIT');tx=false;fenced=true;
  say('FINAL_PARITY_PASS tables='+tables.length+' rows='+total+' sequences='+seq.length);
  phase='authority';authorityAttempt=true;
  await b.query('BEGIN');
  try{await b.query('CREATE SCHEMA IF NOT EXISTS _noetfield_cutover');await b.query('CREATE TABLE IF NOT EXISTS _noetfield_cutover.foundry_receipt(marker text PRIMARY KEY,completed_at timestamptz DEFAULT now())');await b.query('INSERT INTO _noetfield_cutover.foundry_receipt(marker) VALUES($1) ON CONFLICT DO NOTHING',[mark]);await b.query('COMMIT')}catch(e){await b.query('ROLLBACK');throw e}
  if(!await marker(b))throw Error('authority marker absent');
  process.env.DATABASE_URL=target;say('NEON_AUTHORITATIVE');
 }catch(err){
  say('FAILED phase='+phase+' code='+(err.code||err.name));
  if(tx&&a){await a.query('ROLLBACK').catch(()=>{});tx=false}
  let known=false,authoritative=false;
  try{if(b){authoritative=await marker(b);known=true}}catch{}
  if(authoritative){process.env.DATABASE_URL=target;say('NEON_AUTHORITY_READBACK')}
  else if((fenced||authorityAttempt)&&!known)throw Error('authority uncertain; source remains read-only');
  else if(fenced&&a){await a.query('SET default_transaction_read_only=off');await a.query('ALTER DATABASE '+dbName+' RESET default_transaction_read_only');await a.query('ALTER DATABASE '+dbName+' RESET noetfield.foundry_cutover');say('SOURCE_RESTORED')}
  else{say('SOURCE_RETAINED')}
 }finally{
  if(dir)await rm(dir,{recursive:true,force:true});
  if(a)await a.end();if(b)await b.end();
  if(maintenance)await new Promise(ok=>maintenance.close(ok));
 }
}
await main();
try { await startupStep('server_import',()=>import('../src/server.mjs')); }
catch { process.exit(1); }
