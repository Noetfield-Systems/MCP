import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {secureAccessClient,verifySecureAccessReceipt} from '../docs/contracts/secure-access-client.mjs';
import {digest,secureAccessSigner} from '../src/secure-access-signing.mjs';

const {privateKey}=generateKeyPairSync('ed25519');
const signer=secureAccessSigner(privateKey.export({type:'pkcs8',format:'der'}).toString('base64url'));
const args={nested:[-0,1.05,0.000001,0.0000001,null], '😀':'e\u0301','\ufb33':'\u05d1',array:[true,2]};
const expected_binding={
 request_id:randomUUID(),workflow_id:randomUUID(),project_id:randomUUID(),workload_id:randomUUID(),
 source_id:randomUUID(),operation:'fixture_read',source_revision:4
};
const binding={...expected_binding,arguments_sha256:digest(args)};
const receipt={version:'foundry.secure-access.receipt.v1',binding,binding_sha256:digest(binding),
 audit_id:randomUUID(),state:'provider_success',verification:'authenticated_mcp_response',observed_at:new Date().toISOString()};
const evidence={envelope:signer.envelope(receipt),public_key:signer.public,pinned_key_id:signer.public.key_id,
 expected_binding,arguments:args};
function check(input,accepted){
 const child=spawnSync('python3',['docs/contracts/verify_secure_access_v1.py'],{input:JSON.stringify(input),encoding:'utf8'});
 assert.equal(child.status,accepted?0:1,child.stderr);
 assert.equal(JSON.parse(child.stdout).verified,accepted);
}
check(evidence,true);
check({...evidence,expected_binding:{...expected_binding,workflow_id:randomUUID()}},false);
check({...evidence,pinned_key_id:'0'.repeat(64)},false);
check({...evidence,arguments:{...args,nested:[1]}},false);
check({...evidence,envelope:{...evidence.envelope,receipt:{...receipt,state:'provider_error'}}},false);
for(const malformed of [NaN,Infinity,9007199254740992,'\ud800'])assert.throws(()=>digest({value:malformed}),/INVALID_CANONICAL_JSON/);
assert.deepEqual(verifySecureAccessReceipt(evidence.envelope, signer.public,[signer.public.key_id],expected_binding,args),receipt);
const client=secureAccessClient({origin:'https://fixture.example',workloadKey:'fdy_fixture_canary',pinnedKeys:[signer.public.key_id],
 fetcher:async(url,init)=>{
  assert.equal(new URL(url).origin,'https://fixture.example');
  assert.equal(init.redirect,'error');
  if(url.includes('verification-key')){
   assert.equal(init.headers.Authorization,undefined);
   return Response.json(signer.public);
  }
  assert.equal(init.headers.Authorization,'Bearer fdy_fixture_canary');
  return Response.json(evidence.envelope);
 }});
assert.deepEqual(await client.execute(expected_binding,args),receipt);
assert.deepEqual(await client.receipt(expected_binding,args),receipt);
console.log('SECURE_ACCESS_NODE_PYTHON_VERIFICATION_PASS');
