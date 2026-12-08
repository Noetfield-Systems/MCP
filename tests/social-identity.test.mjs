import {createHash} from 'node:crypto';
import test from 'node:test';import assert from 'node:assert/strict';import {safeReturn,pkceChallenge,verifiedIdentity,providerConfig,legacyCallbackForward,destination,canUseExistingGoogleAccount,resolveAccount,providerFailure,recoverUnusedGoogleAccount} from '../src/social-identity.mjs';
test('identity redirects stay within allowed product journeys',()=>{for(const v of ['//evil.example','https://evil.example','/\\evil.example','/api/keys','javascript:alert(1)'])assert.equal(safeReturn(v),'/#studio');assert.equal(safeReturn('/judgeme.html?x=1'),'/judgeme.html');assert.equal(safeReturn('/oauth/authorize?state=abc'),'/oauth/authorize?state=abc')});
test('PKCE uses RFC 7636 S256 vector',()=>assert.equal(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'));
test('Google and GitHub require verified identity and stable subject',()=>{assert.deepEqual(verifiedIdentity('google',{sub:'123',email:'Person@example.com',email_verified:true}),{subject:'123',email:'person@example.com'});assert.throws(()=>verifiedIdentity('google',{sub:'123',email:'x@example.com',email_verified:false}));assert.deepEqual(verifiedIdentity('github',{id:123},[{email:'x@example.com',verified:true,primary:true}]),{subject:'123',email:'x@example.com'});assert.throws(()=>verifiedIdentity('github',{id:123},[{email:'x@example.com',verified:false,primary:true}]));assert.equal(providerConfig('constructor'),null)});

test('Google branded callback can be set independently of GitHub and legacy public origin',()=>{
 const values={PUBLIC_URL:'https://legacy.example.com',FOUNDRY_GOOGLE_AUTH_ORIGIN:'https://mcp.noetfield.com',FOUNDRY_GOOGLE_CLIENT_ID:'test-id',FOUNDRY_GOOGLE_CLIENT_SECRET:'test-secret',FOUNDRY_GITHUB_CLIENT_ID:'test-id',FOUNDRY_GITHUB_CLIENT_SECRET:'test-secret'};
 const prior=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));
 try{Object.assign(process.env,values);assert.equal(providerConfig('google').callback,'https://mcp.noetfield.com/api/auth/social/google/callback');assert.equal(providerConfig('github').callback,'https://legacy.example.com/api/auth/social/github/callback');}
 finally{for(const [k,v] of Object.entries(prior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});

test('AI workspace return targets are same-origin and restrict context keys',()=>{assert.equal(safeReturn('/chat'),'/chat');assert.equal(safeReturn('/chat?agent=12345678-1234-1234-1234-123456789abc&next=https://evil.example'),'/chat?agent=12345678-1234-1234-1234-123456789abc');assert.equal(safeReturn('/workflows?redirect=//evil.example'),'/workflows');assert.equal(safeReturn('//evil.example/chat'),'/#studio')});

test('GitHub legacy callback returns to branded browser without changing token exchange URI',()=>{
 const host='mcp-foundry-web-production.up.railway.app',cfg={origin:'https://'+host},state='a'.repeat(43),query={state,code:'test-code',ignored:'not-forwarded'};
 const u=new URL(legacyCallbackForward('github',host,cfg,'',query));
 assert.equal(u.origin,'https://mcp.noetfield.com');assert.equal(u.pathname,'/api/auth/social/github/callback');assert.equal(u.searchParams.get('state'),state);assert.equal(u.searchParams.get('code'),'test-code');assert.equal(u.searchParams.has('ignored'),false);
 for(const args of [['google',host,cfg,'',query],['github',host,cfg,'existing-browser-cookie',query],['github','mcp.noetfield.com',cfg,'',query],['github',host,{origin:'https://mcp.noetfield.com'},'',query],['github',host,cfg,'',{state:'bad',code:'test-code'}],['github',host,cfg,'',{state,code:['bad']}],['github',host,cfg,'',{state,error:'bad redirect'}]])assert.equal(legacyCallbackForward(...args),null);
 const denied=new URL(legacyCallbackForward('github',host,cfg,'',{state,error:'access_denied'}));assert.equal(denied.searchParams.get('error'),'access_denied');
});
test('failed social login keeps workspace continuation and visible error on sign-in',()=>{
 const path='/chat?project=12345678-1234-1234-1234-123456789abc';
 const u=new URL(destination(path,'SIGN_IN_TO_LINK'),'https://mcp.noetfield.com');
 assert.equal(u.pathname,'/signin');assert.equal(u.searchParams.get('next'),path);assert.equal(u.searchParams.get('auth_error'),'SIGN_IN_TO_LINK');
 assert.equal(destination(path),path);assert.equal(destination('/#studio','INVALID_STATE'),'/signin?next=%2Fchat&auth_error=INVALID_STATE');
 assert.equal(destination('/#studio','SIGN_IN_TO_LINK'),'/signin?next=%2Fchat&auth_error=SIGN_IN_TO_LINK');
 assert.equal(destination('/#studio'),'/#studio');
 assert.equal(destination('/account.html','IDENTITY_ALREADY_LINKED'),'/account.html?auth_error=IDENTITY_ALREADY_LINKED');
});

test('standalone Google login creates a new account and persists its session without GitHub or a password',async()=>{
 const identity=verifiedIdentity('google',{sub:'google-123',email:'new-user@gmail.com',email_verified:true});
 let id,session,linked;const queries=[];
 const db={async query(sql,args=[]){queries.push(sql);
  if(sql.startsWith('SELECT account_id FROM account_identities'))return {rows:linked?[{account_id:linked}]:[]};
  if(sql.startsWith('SELECT id,email_verified_at'))return {rows:[]};
  if(sql.startsWith('INSERT INTO accounts')){id=args[0];assert.equal(args[1],identity.email);assert.equal(args[2],'SOCIAL_ONLY');}
  if(sql.startsWith('INSERT INTO account_identities')){assert.equal(args[0],'google');assert.equal(args[1],identity.subject);linked=args[2];}
  if(sql.startsWith('INSERT INTO sessions')){assert.equal(args[1],id);session=args[0];}
  return {rows:[]};},release(){}};
 const sid=await resolveAccount('google',identity,{},null,{connect:async()=>db,activation:async()=>{}});
 assert.ok(sid&&session&&id&&linked===id);assert.ok(queries.includes('COMMIT'));assert.equal(session,createHash('sha256').update(sid).digest('hex'));
});
test('Google-only login safely reuses a verified Gmail account but never overwrites another Google subject',()=>{
 const identity=verifiedIdentity('google',{sub:'123',email:'existing@gmail.com',email_verified:true});
 const existing={id:'a',email_verified_at:new Date()};
 assert.equal(canUseExistingGoogleAccount('google',identity,existing,null),true);
 assert.equal(canUseExistingGoogleAccount('google',identity,existing,{subject:'123'}),true);
 assert.equal(canUseExistingGoogleAccount('google',identity,existing,{subject:'other'}),false);
 assert.equal(canUseExistingGoogleAccount('google',identity,{id:'a',email_verified_at:null},null),false);
 assert.equal(canUseExistingGoogleAccount('github',identity,existing,null),false);
 for(const profile of [{sub:'123',email:'a@example.com',email_verified:true},{sub:'123',email:'a@example.com',email_verified:true,hd:'example.com'}])assert.equal(canUseExistingGoogleAccount('google',verifiedIdentity('google',profile),existing,null),false);
});
test('provider configuration errors are distinct from an expired authorization code',()=>{
 assert.equal(providerFailure('invalid_client'),'OAUTH_CLIENT_CONFIGURATION');
 assert.equal(providerFailure('redirect_uri_mismatch'),'OAUTH_CALLBACK_CONFIGURATION');
 assert.equal(providerFailure('invalid_grant'),'OAUTH_CODE_REJECTED');
 assert.equal(providerFailure('org_internal'),'OAUTH_ACCESS_RESTRICTED');
 assert.equal(providerFailure('__proto__'),'PROVIDER_REQUEST_FAILED');
});

test('authoritative Google proof recovers unused unverified signup, replaces stale password and creates session on same account',async()=>{
 const identity=verifiedIdentity('google',{sub:'g-recovery-1',email:'abandoned@gmail.com',email_verified:true});
 const existing={id:'recovered-account',email_verified_at:null,password_hash:'old-hash',plan:'free',stripe_customer_id:null};
 let linked,session,recovered=false;const queries=[];
 const db={async query(sql,args=[]){queries.push(sql);
  if(sql.startsWith('SELECT account_id FROM account_identities'))return {rows:linked?[{account_id:linked}]:[]};
  if(sql.startsWith('SELECT id,email_verified_at'))return {rows:[existing]};
  if(sql.startsWith('SELECT subject FROM'))return {rows:[]};
  if(sql.includes('FROM pg_constraint'))return {rows:[{schema_name:'public',table_name:'activation_events',column_name:'account_id'},{schema_name:'public',table_name:'growth_links',column_name:'owner_id'},{schema_name:'public',table_name:'account_passkeys',column_name:'account_id'},{schema_name:'public',table_name:'sessions',column_name:'account_id'}]};
  if(sql.startsWith('SELECT 1 FROM'))return {rowCount:0,rows:[]};
  if(sql.startsWith("UPDATE accounts SET password_hash='SOCIAL_ONLY'")){assert.deepEqual(args,[existing.id,'old-hash']);recovered=true;return {rowCount:1,rows:[]}}
  if(sql.startsWith('INSERT INTO accounts'))assert.fail('must not create duplicate account');
  if(sql.startsWith('INSERT INTO account_identities')){assert.equal(recovered,true);linked=args[2]}
  if(sql.startsWith('INSERT INTO sessions')){assert.equal(args[1],existing.id);session=args[0]}
  return {rows:[]}},release(){}};
 const sid=await resolveAccount('google',identity,{},null,{connect:async()=>db,activation:async()=>{}});
 assert.equal(linked,existing.id);assert.equal(session,createHash('sha256').update(sid).digest('hex'));assert.ok(recovered&&queries.includes('COMMIT'));
});
test('recovery never takes over an account with existing sessions, credentials, data, billing or a conflicting identity',async()=>{
 const identity=verifiedIdentity('google',{sub:'g',email:'existing@gmail.com',email_verified:true});
 const existing={id:'a',email_verified_at:null,password_hash:'old',plan:'free',stripe_customer_id:null};
 for(const table of ['sessions','account_passkeys','account_identities','servers','foundry_organization_members','api_keys','identity_email_tokens','chat_projects']){
  const db={async query(sql){if(sql.includes('FROM pg_constraint'))return {rows:[{schema_name:'public',table_name:table,column_name:'account_id'}]};if(sql.startsWith('SELECT 1 FROM'))return {rowCount:1};assert.fail('must not update existing account')}};
  assert.equal(await recoverUnusedGoogleAccount(db,'google',identity,existing,null),false);
 }
 const untouched={async query(){assert.fail('must not modify protected account')}};
 for(const change of [{plan:'paid'},{stripe_customer_id:'cus_test'},{email_verified_at:new Date()},{password_hash:'SOCIAL_ONLY'}])assert.equal(await recoverUnusedGoogleAccount(untouched,'google',identity,{...existing,...change},null),false);
 assert.equal(await recoverUnusedGoogleAccount(untouched,'google',identity,existing,{subject:'other'}),false);
 assert.equal(await recoverUnusedGoogleAccount(untouched,'google',{...identity,authoritativeEmail:false},existing,null),false);
});
