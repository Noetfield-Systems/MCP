import test from 'node:test';import assert from 'node:assert/strict';import {safeReturn,pkceChallenge,verifiedIdentity,providerConfig} from '../src/social-identity.mjs';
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
