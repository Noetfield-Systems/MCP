import test from 'node:test';
import assert from 'node:assert/strict';
import {providerCatalog,resolveProviderStarter} from '../src/provider-starters.mjs';
import {toolUrl,upstreamCredentialHeaders,redactUpstreamCredential} from '../src/security.mjs';
import {writeDefinition,writeInput,resendReceiptReadback,verifyResendReceipt} from '../src/managed-write.mjs';

test('five source-backed provider starters are honest and expose no secret or verified claim',()=>{
 const catalog=providerCatalog();
 assert.deepEqual(catalog.map(x=>x.id),['cloudflare','resend','meta_ads','hugging_face','n8n']);
 assert.equal(catalog.reduce((n,p)=>n+p.tool_count,0),13);
 for(const p of catalog){
  assert.equal(p.live_verified,false);
  assert.equal(p.mode,p.id==='resend'?'authorized-actions':'read-only');
  assert.ok(p.docs.startsWith('https://'));
  assert.ok(!('api_key' in p)&&!('token_cipher' in p));
 }
});
test('starter endpoints remain pinned, bounded and read-only',()=>{
 const inputs={cloudflare:{account_id:'abc'},resend:{domain_id:'id'},meta_ads:{account_id:'123'},hugging_face:{search:'Qwen'},n8n:{}};
 for(const p of providerCatalog()){
  const resolved=resolveProviderStarter(p.id,p.id==='n8n'?'https://automation.example.com':undefined);
  for(const tool of resolved.tools){
   if(tool.method!=='GET'){assert.equal(p.id,'resend');assert.equal(writeDefinition(tool).target,tool.url);continue;}
   assert.equal(new URL(toolUrl(tool,{...inputs[p.id],email_id:'fixture-id'})).origin,resolved.origin);
  }
 }
 assert.equal(toolUrl(resolveProviderStarter('hugging_face').tools[0],{search:'Qwen'}),'https://huggingface.co/api/models?limit=10&search=Qwen');
 assert.equal(toolUrl(resolveProviderStarter('meta_ads').tools[1],{account_id:'123'}),'https://graph.facebook.com/v26.0/act_123/campaigns?fields=id,name,status,objective&limit=10');
 assert.equal(resolveProviderStarter('n8n','https://automation.example.com').tools[0].url,'https://automation.example.com/api/v1/workflows?limit=10');
});
test('only the n8n starter accepts a user-owned public HTTPS origin',()=>{
 for(const url of ['http://example.com','https://127.0.0.1','https://localhost','https://example.com/path','https://example.com/?x=1','https://example.com/#secret','https://user:pass@example.com','https://example.com:8080'])assert.throws(()=>resolveProviderStarter('n8n',url));
 assert.throws(()=>resolveProviderStarter('n8n'));
 assert.throws(()=>resolveProviderStarter('cloudflare','https://other.example.com'));
 assert.throws(()=>resolveProviderStarter('constructor'));
});
test('provider credentials use only the declared header; n8n cannot dispatch writes',()=>{
 const value='Bearer test_credential_123456';
 assert.deepEqual(upstreamCredentialHeaders(value),{Authorization:value});
 assert.deepEqual(upstreamCredentialHeaders(value,'n8n-api-key'),{'X-N8N-API-KEY':'test_credential_123456'});
 assert.throws(()=>upstreamCredentialHeaders(value,'arbitrary-header'));
 assert.throws(()=>upstreamCredentialHeaders(value,'n8n-api-key','POST'));
 assert.throws(()=>upstreamCredentialHeaders(undefined,'n8n-api-key'));
 assert.throws(()=>upstreamCredentialHeaders('Bearer invalid\r\nheader','bearer'));
 assert.deepEqual(upstreamCredentialHeaders(undefined),{});
 assert.equal(redactUpstreamCredential('{"next":"https://example.com/?access_token=test_credential_123456"}',value),'{"next":"https://example.com/?access_token=[REDACTED]"}');
});

test('Resend action pins generated email IDs to same host and independently verifies recipient and subject',()=>{
 const tool=resolveProviderStarter('resend').tools.find(t=>t.name==='send_transactional_email');
 const input=writeInput(tool,{from:'sender@example.com',to:'recipient@example.com',subject:'Receipt',text:'Fixture only',request_id:'test-request-123'});
 assert.deepEqual(input.body.to,['recipient@example.com']);
 const id='4ef9a417-02e9-4d39-ad75-9611e0fcc33c';
 const observed=resendReceiptReadback(JSON.stringify({id}),input.body);
 assert.equal(observed.url,'https://api.resend.com/emails/'+id);
 assert.deepEqual(verifyResendReceipt(JSON.stringify({id,subject:'Receipt',to:['recipient@example.com'],last_event:'sent'}),observed,input.body),{id,last_event:'sent'});
 assert.throws(()=>resendReceiptReadback(JSON.stringify({id:'https://evil.example'}),input.body));
 assert.throws(()=>verifyResendReceipt(JSON.stringify({id,subject:'Receipt',to:['other@example.com']}),observed,input.body));
 assert.throws(()=>writeDefinition({...tool,url:'https://elsewhere.example/emails'}));
 assert.throws(()=>writeInput(tool,{...input.body,to:'a@example.com,b@example.com',request_id:'test-request-123'}));
});
