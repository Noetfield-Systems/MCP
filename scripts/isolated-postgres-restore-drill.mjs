// Destructive changes are confined to two randomly named local disposable PostgreSQL
// databases. NEVER run this against customer production or Railway's real database.
// Tests schema + representative records via actual pg_dump -> pg_restore -> readback.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import pg from 'pg';

const adminUrl=process.env.DRILL_ADMIN_URL;
if(!adminUrl)throw Error('DRILL_ADMIN_URL_REQUIRED (local CI postgres admin only)');
const admin=new URL(adminUrl);
if(!['localhost','127.0.0.1','[::1]'].includes(admin.hostname)||admin.pathname!=='/postgres'||admin.protocol!=='postgresql:')
 throw Error('REFUSING_NONLOCAL_OR_NON_DISPOSABLE_POSTGRES');
const suffix=randomBytes(4).toString('hex');
const sourceName='fdy_drill_src_'+suffix,targetName='fdy_drill_restore_'+suffix;
const nameRE=/^fdy_drill_(?:src|restore)_[a-f0-9]{8}$/;
const urlFor=name=>{const u=new URL(adminUrl);u.pathname='/'+name;return u.toString();};
const cliEnv=name=>({...process.env,PGHOST:admin.hostname.replaceAll('[','').replaceAll(']',''),
 PGPORT:admin.port||'5432',PGUSER:decodeURIComponent(admin.username),
 PGPASSWORD:decodeURIComponent(admin.password),PGDATABASE:name,PGSSLMODE:'disable'});
const adminClient=new pg.Client({connectionString:adminUrl,connectionTimeoutMillis:4000});
const execute=(command,args,env)=>{
 const result=spawnSync(command,args,{env,encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe']});
 if(result.error||result.status!==0)throw Error(command+' failed: '+(result.error?.code||result.status)+' '+String(result.stderr).slice(-400));
};
let dir;
try{
 await adminClient.connect();
 for(const name of [sourceName,targetName]){
  assert.ok(nameRE.test(name));
  await adminClient.query('CREATE DATABASE "'+name+'"');
 }
 process.env.DATABASE_URL=urlFor(sourceName);
 const {initDb,pool,q}=await import('../src/db.mjs');
 await initDb();
 const account=randomUUID(),server=randomUUID(),tool=randomUUID(),lead=randomUUID(),order=randomUUID();
 const snapshot={tools:[{name:'source_checked_item',description:'Disposable CI fixture',method:'GET',url:'https://example.org/api/items',params:[]}]};
 await q('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3)',[account,'restore-fixture-'+suffix+'@foundry.invalid','ci-never-real-auth']);
 await q("INSERT INTO servers(id,owner_id,slug,name,status,published_snapshot,published_revision) VALUES($1,$2,$3,$4,'published',$5::jsonb,1)",[server,account,'ci-restore-'+suffix,'CI restoration fixture',JSON.stringify(snapshot)]);
 await q('INSERT INTO tools(id,server_id,name,description,url) VALUES($1,$2,$3,$4,$5)',[tool,server,'source_checked_item','CI fixture','https://example.org/api/items']);
 await q('INSERT INTO pilot_leads(id,email,contact_name,project_brief) VALUES($1,$2,$3,$4)',[lead,'buyer-fixture-'+suffix+'@foundry.invalid','CI Disposable Buyer','Disposable restore test, not an actual lead or customer']);
 await q("INSERT INTO pilot_orders(id,lead_id,payment_token_hash,amount_cents,currency,description,offer_type) VALUES($1,$2,$3,19900,'cad',$4,'quickstart')",
  [order,lead,'ci-dummy-token-'+suffix,'CI restore test only; no money collected or paid event']);
 // Test the actual email routes in the disposable database, never a live sender.
 process.env.PUBLIC_URL='https://foundry.example';process.env.FOUNDRY_RESEND_API_KEY='disposable-ci-only';process.env.FOUNDRY_AUTH_FROM='test@foundry.invalid';
 const {default:express}=await import('express');
 const {emailIdentityRouter}=await import('../src/email-identity.mjs');
 const delivered=[];const identityApp=express();identityApp.use(express.json());
 identityApp.use(emailIdentityRouter({deliver:async(_cfg,to,kind,secret)=>{delivered.push({to,kind,secret})}}));
 const identityServer=identityApp.listen(0,'127.0.0.1');
 try{
  await new Promise((resolve,reject)=>{identityServer.once('listening',resolve);identityServer.once('error',reject)});
  const identityBase='http://127.0.0.1:'+identityServer.address().port;
  const post=(route,body,cookie='')=>fetch(identityBase+route,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
  const cookieFrom=response=>response.headers.getSetCookie().map(x=>x.split(';')[0]).filter(x=>!x.endsWith('=')).join('; ');
  const emailAddress='identity-fixture-'+suffix+'@foundry.invalid';
  const request=await post('/api/auth/email/request',{kind:'login',email:emailAddress,return_to:'/judgeme.html'});
  assert.equal(request.status,202);assert.equal(delivered.length,1);
  const tokenValue=delivered[0].secret,flowCookie=cookieFrom(request);
  assert.ok(flowCookie.includes('mcpf_email_flow='));
  assert.equal((await post('/api/auth/email/inspect',{token:tokenValue})).status,400,'no cross-browser redemption');
  const inspect=await post('/api/auth/email/inspect',{token:tokenValue},flowCookie);
  assert.deepEqual(await inspect.json(),{kind:'login'});
  const signedIn=await post('/api/auth/email/consume',{token:tokenValue},flowCookie);
  assert.equal(signedIn.status,200);assert.equal((await signedIn.json()).return_to,'/judgeme.html');
  assert.ok(cookieFrom(signedIn).includes('mcpf_session='));
  assert.equal((await post('/api/auth/email/consume',{token:tokenValue},flowCookie)).status,400,'replay rejected');
  const verifiedAccount=(await q('SELECT id,email_verified_at,password_hash FROM accounts WHERE email=$1',[emailAddress])).rows[0];
  assert.ok(verifiedAccount.email_verified_at);assert.equal(verifiedAccount.password_hash,'SOCIAL_ONLY');
  const existing=await post('/api/auth/email/request',{kind:'login',email:'restore-fixture-'+suffix+'@foundry.invalid'});
  assert.equal(existing.status,202);assert.equal(delivered.length,1,'unverified account cannot be silently claimed');
  const reset=await post('/api/auth/email/request',{kind:'reset',email:emailAddress});
  assert.equal(reset.status,202);assert.equal(delivered.length,2);
  const password='DisposableIdentity!'+suffix;
  const changed=await post('/api/auth/email/consume',{token:delivered[1].secret,password},cookieFrom(reset));
  assert.equal(changed.status,200);
  const {passwordMatches}=await import('../src/security.mjs');
  assert.ok(passwordMatches(password,(await q('SELECT password_hash FROM accounts WHERE id=$1',[verifiedAccount.id])).rows[0].password_hash));
  assert.equal((await q('SELECT count(*)::int n FROM sessions WHERE account_id=$1',[verifiedAccount.id])).rows[0].n,0,'reset revokes browser sessions');
  assert.equal((await post('/api/auth/email/consume',{token:delivered[1].secret,password},cookieFrom(reset))).status,400);
  await q('DELETE FROM accounts WHERE id=$1',[verifiedAccount.id]);
  console.log('FOUNDRY_EMAIL_ISOLATED_E2E_PASS '+JSON.stringify({magic_login:true,verified_email:true,reset:true,replay_rejected:true,cross_browser_denied:true,legacy_account_protected:true,session_revocation:true,delivery:'injected_test_transport',real_inbox_delivery:false}));
 }finally{await new Promise(resolve=>identityServer.close(resolve));delete process.env.FOUNDRY_RESEND_API_KEY;delete process.env.FOUNDRY_AUTH_FROM;delete process.env.PUBLIC_URL;}
 // Actual HTTP access checks on disposable records, using real session auth.
 const {default:ordersExpress}=await import('express');
 const {customerOrdersRouter}=await import('../src/customer-orders.mjs');
 const buyerId=randomUUID(),otherId=randomUUID(),unverifiedId=randomUUID();
 const buyerEmail='buyer-fixture-'+suffix+'@foundry.invalid';
 const buyerSession=randomBytes(32).toString('hex'),otherSession=randomBytes(32).toString('hex'),unverifiedSession=randomBytes(32).toString('hex');
 const digest=x=>createHash('sha256').update(x).digest('hex');
 await q('INSERT INTO accounts(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now()),($4,$5,$3,now()),($6,$7,$3,NULL)',[buyerId,buyerEmail,'ci-never-real-auth',otherId,'other-'+suffix+'@foundry.invalid',unverifiedId,'unverified-'+suffix+'@foundry.invalid']);
 for(const [id,secret] of [[buyerId,buyerSession],[otherId,otherSession],[unverifiedId,unverifiedSession]])await q("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(secret),id]);
 await q("UPDATE pilot_orders SET status='paid',completed_at=now(),stripe_payment_intent_id='pi_disposable_fixture',stripe_checkout_session_id='cs_test_disposable_fixture' WHERE id=$1",[order]);
 const orderApp=ordersExpress();orderApp.use(ordersExpress.json());orderApp.use(customerOrdersRouter());
 const orderServer=orderApp.listen(0,'127.0.0.1');
 try{
  await new Promise((resolve,reject)=>{orderServer.once('listening',resolve);orderServer.once('error',reject)});
  const url='http://127.0.0.1:'+orderServer.address().port;
  const req=(secret,path='/api/me/orders',body)=>fetch(url+path,{method:body?'POST':'GET',headers:{...(secret?{Cookie:'mcpf_session='+secret}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await req(null)).status,401);
  assert.equal((await req(unverifiedSession)).status,403);
  assert.deepEqual((await (await req(otherSession)).json()).orders,[]);
  const own=await (await req(buyerSession)).json();assert.equal(own.orders.length,1);assert.equal(own.orders[0].id,order);
  for(const key of ['stripe_payment_intent_id','stripe_checkout_session_id','payment_token_hash','email','customer_acceptance_reference'])assert.ok(!(key in own.orders[0]));
  const date=new Date(Date.now()+86400000*7).toISOString().slice(0,10),route='/api/me/orders/'+order+'/start-date';
  assert.equal((await req(otherSession,route,{start_date:date})).status,404);
  const requested=await req(buyerSession,route,{start_date:date});assert.equal(requested.status,200);assert.equal((await requested.json()).booking_confirmed,false);
  assert.equal((await (await req(buyerSession)).json()).orders[0].requested_start_date,date);
  console.log('CUSTOMER_ORDERS_ISOLATED_HTTP_PASS verified_owner:true cross_account_denied:true no_processor_ids:true schedule_readback:true no_real_payment:true');
 }finally{
  await new Promise(resolve=>orderServer.close(resolve));
  await q("UPDATE pilot_orders SET status='offered',completed_at=NULL,stripe_payment_intent_id=NULL,stripe_checkout_session_id=NULL,requested_start_date=NULL WHERE id=$1",[order]);
  await q('DELETE FROM accounts WHERE id=ANY($1::uuid[])',[[buyerId,otherId,unverifiedId]]);
 }
 const before=(await q("SELECT id,slug,published_snapshot FROM servers WHERE id=$1",[server])).rows[0];
 const tableQuery="SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='public' ORDER BY tablename";
 const beforeTables=(await q(tableQuery)).rows.map(x=>x.tablename);
 await pool.end();
 dir=await mkdtemp(path.join(tmpdir(),'fdy-restore-'));
 const filename=path.join(dir,'postgres-snapshot.dump');
 execute('pg_dump',['--format=custom','--no-owner','--no-acl','--file',filename],cliEnv(sourceName));
 const dumpSize=(await stat(filename)).size;
 assert.ok(dumpSize>2048,'Backup is unexpectedly empty');
 execute('pg_restore',['--exit-on-error','--single-transaction','--no-owner','--no-acl','--dbname',targetName,filename],cliEnv(targetName));
 const restored=new pg.Client({connectionString:urlFor(targetName)});
 try{
  await restored.connect();
  const afterTables=(await restored.query(tableQuery)).rows.map(x=>x.tablename);
  assert.deepEqual(afterTables,beforeTables,'Schema tables did not restore');
  const after=(await restored.query('SELECT id,slug,published_snapshot FROM servers WHERE id=$1',[server])).rows[0];
  assert.deepEqual(after,before,'Published customer MCP metadata did not restore');
  const fixtureOrder=(await restored.query('SELECT status,amount_cents,accepted_at FROM pilot_orders WHERE id=$1',[order])).rows[0];
  assert.equal(fixtureOrder.status,'offered');assert.equal(fixtureOrder.amount_cents,19900);
  assert.equal(fixtureOrder.accepted_at,null,'No fictitious accepted order should be generated');
  const token=(await restored.query('SELECT count(*)::int n FROM tools WHERE server_id=$1',[server])).rows[0].n;
  assert.equal(token,1,'Tool definitions not restored');
  const sha=createHash('sha256').update(await readFile(filename)).digest('hex');
  console.log(JSON.stringify({kind:'ISOLATED_POSTGRES_RESTORE_PASS',source:'disposable-local',
   tables:afterTables.length,fixture_server_restored:true,published_revision:1,
   non_paid_fixture_order_restored:true,dump_bytes:dumpSize,archive_sha256:sha,
   production_backup_verified:false,production_restore_performed:false}));
 }finally{await restored.end().catch(()=>{});}
}finally{
 if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});
 if(adminClient._connected){
  for(const name of [sourceName,targetName].reverse()){
   if(nameRE.test(name)){
    try{await adminClient.query('DROP DATABASE IF EXISTS "'+name+'" WITH (FORCE)');}
    catch(error){console.error('cleanup_disposable_db_failed',name,error.code);}
   }
  }
 }
 await adminClient.end().catch(()=>{});
}
