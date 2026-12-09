import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {encryptToken,decryptToken,pkcePair,refreshedConnectionFields,outboundProviders,outboundTargetAllowed,exchangeOutbound,outboundWriteAllowed,hasOutboundScopes} from '../src/oauth.mjs';
import {safeGet} from '../src/security.mjs';

test('PKCE verifier is random and SHA256 challenge matches independently',()=>{
 const a=pkcePair(),b=pkcePair();
 assert.notEqual(a.verifier,b.verifier);
 assert.ok(a.verifier.length>=43);
 assert.equal(a.challenge,createHash('sha256').update(a.verifier).digest('base64url'));
});
test('AES-GCM encrypted OAuth tokens are owner-bound and tamper-evident',()=>{
 const prior=process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY;
 process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=randomBytes(32).toString('hex');
 try{
  const id='ad2c63ad-3c23-4491-afdf-b65e38aba115';
  const encrypted=encryptToken('ghu_private_test_TOKEN_1234567',id);
  assert.ok(!encrypted.includes('ghu_private_test_TOKEN_1234567'));
  assert.equal(decryptToken(encrypted,id),'ghu_private_test_TOKEN_1234567');
  assert.throws(()=>decryptToken(encrypted,'another-account'),/Unsupported state|unable to authenticate|authenticate data/i);
  const broken=encrypted.slice(0,-3)+'foo';
  assert.throws(()=>decryptToken(broken,id));
 }finally{if(prior===undefined)delete process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY;else process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=prior;}
});
test('OAuth bearer tokens cannot be forwarded to an arbitrary GET endpoint',async()=>{
 await assert.rejects(()=>safeGet('https://api.example.com/anything',{authorization:'Bearer ghp_12345678901234567890'}),/UPSTREAM_AUTH_HOST_OR_TOKEN_INVALID/);
 await assert.rejects(()=>safeGet('https://127.0.0.1/admin',{authorization:'Bearer ghp_12345678901234567890'}));
 await assert.rejects(()=>safeGet('https://api.github.com/user',{authorization:'token 123456789012'}),/UPSTREAM_AUTH_HOST_OR_TOKEN_INVALID/);
});

test('outbound OAuth refresh retains omitted refresh token and scope; accepts rotation',()=>{
 const prior=process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY;
 process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=randomBytes(32).toString('hex');
 try{
  const id='owner',old=encryptToken('old_refresh_token',id),current={refresh_cipher:old,scopes:'read:user'};
  const [access,refresh,scope,expires]=refreshedConnectionFields({access_token:'new_access_token',expires_in:3600},current,id,1000);
  assert.equal(decryptToken(access,id),'new_access_token');
  assert.equal(refresh,old);assert.equal(scope,'read:user');assert.equal(expires.getTime(),3601000);
  const rotated=refreshedConnectionFields({access_token:'next_access_token',refresh_token:'rotated_refresh_token',scope:'user:email',expires_in:120},current,id);
  assert.equal(decryptToken(rotated[1],id),'rotated_refresh_token');assert.equal(rotated[2],'user:email');
  assert.throws(()=>refreshedConnectionFields({access_token:'new_access_token',expires_in:-1},current,id),/OAUTH_INVALID_EXPIRY/);
 }finally{if(prior===undefined)delete process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY;else process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=prior;}
});

test('generic provider config, fixed API host, owner/provider isolation and token exchange',async()=>{
 const names=['PUBLIC_URL','FOUNDRY_OAUTH_ENCRYPTION_KEY','FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON'],prior=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 const provider={name:'Fixture',authorization_url:'https://auth.example.com/authorize',token_url:'https://auth.example.com/token',api_origin:'https://api.example.com/',client_id:'fixture-client',client_secret:'fixture-secret',scope:'read',token_auth_method:'client_secret_basic'};
 try{
  process.env.PUBLIC_URL='https://mcp.noetfield.com';process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=randomBytes(32).toString('hex');process.env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON=JSON.stringify({fixture:provider,other:{...provider,name:'Other'},invalid:{...provider,api_origin:'http://127.0.0.1/'},github:provider});
  assert.deepEqual(Object.keys(outboundProviders()),['fixture','other']);assert.ok(outboundTargetAllowed('fixture','https://api.example.com/resource'));assert.ok(!outboundTargetAllowed('fixture','https://other.example.com/resource'));assert.ok(!outboundTargetAllowed('fixture','http://api.example.com/resource'));
  const cipher=encryptToken('fixture_access_token','owner','fixture');assert.equal(decryptToken(cipher,'owner','fixture'),'fixture_access_token');assert.throws(()=>decryptToken(cipher,'other-owner','fixture'));assert.throws(()=>decryptToken(cipher,'owner','other'));assert.throws(()=>decryptToken(cipher,'owner'));
  const result=await exchangeOutbound('fixture',{grant_type:'authorization_code',code:'fixture-code',code_verifier:'fixture-verifier'},async(url,init)=>{
   assert.equal(url,'https://auth.example.com/token');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Basic '+Buffer.from('fixture-client:fixture-secret').toString('base64'));assert.equal(init.body.has('client_secret'),false);assert.equal(init.body.get('code_verifier'),'fixture-verifier');
   return {ok:true,json:async()=>({access_token:'fixture_access_token',token_type:'Bearer',expires_in:60})};
  });assert.equal(result.access_token,'fixture_access_token');
  process.env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON=JSON.stringify({fixture:{...provider,api_origin:'https://changed.example.com/'}});assert.throws(()=>decryptToken(cipher,'owner','fixture'));
 }finally{for(const n of names)if(prior[n]===undefined)delete process.env[n];else process.env[n]=prior[n]}
});

test('configured OAuth writes require exact consent, same host, and ordinary readback',()=>{
 const names=['PUBLIC_URL','FOUNDRY_OAUTH_ENCRYPTION_KEY','FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON'],prior=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 const provider={authorization_url:'https://auth.example.com/authorize',token_url:'https://auth.example.com/token',api_origin:'https://api.example.com/',client_id:'fixture-client',client_secret:'fixture-secret',scope:'read write',write_scopes:['write']};
 const tool={method:'PATCH',url:'https://api.example.com/record',write_policy:{readback_url:'https://api.example.com/record'}};
 try{
  process.env.PUBLIC_URL='https://mcp.noetfield.com';process.env.FOUNDRY_OAUTH_ENCRYPTION_KEY=randomBytes(32).toString('hex');process.env.FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON=JSON.stringify({fixture:provider,readonly:{...provider,write_scopes:[]},invalid:{...provider,write_scopes:['admin']}});
  assert.equal(hasOutboundScopes('read write',['write']),true);
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal(outboundWriteAllowed('fixture',{...tool,method},'read write'),true);
  for(const scope of ['read','read writer',''])assert.equal(outboundWriteAllowed('fixture',tool,scope),false);
  for(const id of ['github','readonly','invalid','unknown'])assert.equal(outboundWriteAllowed(id,tool,'read write admin'),false);
  assert.equal(outboundWriteAllowed('fixture',{...tool,url:'https://other.example.com/record'},'read write'),false);
  assert.equal(outboundWriteAllowed('fixture',{...tool,write_policy:{readback_url:'https://other.example.com/record'}},'read write'),false);
  assert.equal(outboundWriteAllowed('fixture',{...tool,write_policy:{...tool.write_policy,readback_mode:'resend_email'}},'read write'),false);
 }finally{for(const n of names)if(prior[n]===undefined)delete process.env[n];else process.env[n]=prior[n]}
});
