import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createGitHubAppReader,disabledBranchPrContract} from '../src/github-app-read.mjs';
const principal={id:'12345678-1234-1234-1234-123456789abc',scopes:['github-app:read','builder:read']};
const args={connection_id:'22345678-1234-1234-1234-123456789abc',repository_id:'987'};
const proofRef='32345678-1234-1234-1234-123456789abc',now=()=>1000;
const fakeToken='ghs_'+('X'.repeat(30));
const grant={ownerId:principal.id,connectionId:args.connection_id,repositoryId:args.repository_id,appId:'123',installationId:'456',installationVerified:true,repositorySelection:'selected',suspended:false,revoked:false,permissions:{metadata:'read',contents:'read',pull_requests:'read'},proofRef,expiresAt:3000,token:fakeToken};
const repo={id:987,full_name:'Noetfield-Systems/Example',private:true,default_branch:'main',archived:false,description:'not returned',owner:{email:'not returned'}};
const selected={total_count:1,repositories:[repo]};
const pr={number:17,state:'open',title:'Test',draft:true,base:{repo:{id:987},ref:'main',sha:'a'.repeat(40)},head:{ref:'agent/test',sha:'b'.repeat(40)},body:'not returned'};
const fixture=({g=null,selectedResponse=selected,result=repo}={})=>{
 const calls=[];const reader=createGitHubAppReader({now,resolveReadGrant:async r=>{assert.equal(r.ownerId,principal.id);assert.equal(r.connectionId,args.connection_id);return g??{...grant,permissions:r.operation==='branches'?{metadata:'read',contents:'read'}:r.operation.startsWith('pull_')?{metadata:'read',pull_requests:'read'}:{metadata:'read'}}},get:async(path,opts)=>{calls.push(path);assert.equal(opts.authorizedHost,'api.github.com');assert.equal(opts.authorization,'Bearer '+fakeToken);return {status:200,body:JSON.stringify(path.includes('/installation/repositories')?selectedResponse:result)}}});return {reader,calls}
};
test('installation repository readback then exact selected repo GET; no token or private file body in result',async()=>{
 const {reader,calls}=fixture();
 const result=await reader.read(principal,'repository',args);
 assert.deepEqual(calls,['https://api.github.com/installation/repositories?per_page=2','https://api.github.com/repos/Noetfield-Systems/Example']);
 assert.deepEqual(result.result,{id:'987',full_name:'Noetfield-Systems/Example',private:true,default_branch:'main',archived:false});
 assert.equal(result.evidence.token_repository_readback,true);assert.equal(result.evidence.independent_outcome_verified,false);assert.ok(!JSON.stringify(result).includes(fakeToken));
});
test('scope, exact owner and installation proof, suspended/revoked/expired grant, unknown/write permissions denied before provider call',async()=>{
 for(const g of [{...grant,ownerId:'other'},{...grant,connectionId:proofRef},{...grant,repositoryId:'999'},{...grant,installationVerified:false},{...grant,suspended:true},{...grant,revoked:true},{...grant,expiresAt:1000},{...grant,expiresAt:3601001},{...grant,repositorySelection:'all'},{...grant,permissions:{...grant.permissions,contents:'write'}},{...grant,permissions:{...grant.permissions,administration:'read'}}]){
 const {reader,calls}=fixture({g});await assert.rejects(()=>reader.read(principal,'repository',args),/GITHUB_APP_READ_DENIED/);assert.equal(calls.length,0);
 }
 for(const p of [{...principal,scopes:null},{...principal,scopes:['builder:read']},{...principal,scopes:['github-app:read']}]){const {reader,calls}=fixture();await assert.rejects(()=>reader.read(p,'repository',args));assert.equal(calls.length,0);}
});
test('token must identify exactly one selected repository, not all or mismatched repo',async()=>{
 for(const selectedResponse of [{total_count:2,repositories:[repo,{...repo,id:988}]},{total_count:1,repositories:[{...repo,id:999}]},{total_count:1,repositories:[{...repo,full_name:'evil/../Example'}]}]){
 const {reader,calls}=fixture({selectedResponse});await assert.rejects(()=>reader.read(principal,'repository',args));assert.equal(calls.length,1);
 }
});
test('branch/PR metadata GET only; mismatched PR base repo and arbitrary model URL/tool denied',async()=>{
 let f=fixture({result:[{name:'main',commit:{sha:'a'.repeat(40)},protected:true}]});assert.equal((await f.reader.read(principal,'branches',args)).result[0].name,'main');assert.ok(f.calls[1].endsWith('/branches?per_page=25'));
 f=fixture({result:[pr]});assert.equal((await f.reader.read(principal,'pull_requests',args)).result[0].number,17);assert.ok(f.calls[1].endsWith('/pulls?state=all&per_page=25'));
 f=fixture({result:pr});assert.equal((await f.reader.read(principal,'pull_request',{...args,number:17})).result.number,17);assert.ok(f.calls[1].endsWith('/pulls/17'));
 f=fixture({result:{...pr,base:{...pr.base,repo:{id:999}}}});await assert.rejects(()=>f.reader.read(principal,'pull_request',{...args,number:17}));
 f=fixture();await assert.rejects(()=>f.reader.read(principal,'repository',{...args,url:'https://evil.test'}));await assert.rejects(()=>f.reader.read(principal,'create_branch',args));assert.equal(f.calls.length,0);
});
test('provider failures are sanitized; raw credential-like returned data denied',async()=>{
 const reader=createGitHubAppReader({now,resolveReadGrant:async()=>({...grant,permissions:{metadata:'read'}}),get:async()=>{throw Error(fakeToken)}});
 await assert.rejects(()=>reader.read(principal,'repository',args),e=>e.message==='GITHUB_APP_READ_DENIED'&&!e.message.includes(fakeToken));
 const f=fixture({result:{...repo,default_branch:fakeToken}});await assert.rejects(()=>f.reader.read(principal,'repository',args));
});
test('future write contract explicitly disabled and restricted to agent/*',()=>{
 const p=disabledBranchPrContract({repository_id:'987',branch:'agent/test',base_sha:'a'.repeat(40)});assert.equal(p.enabled,false);assert.ok(p.required.includes('separate_owner_write_approval'));
 assert.throws(()=>disabledBranchPrContract({repository_id:'987',branch:'main',base_sha:'a'.repeat(40)}));
});
test('existing MCP receipt wrapper requires durable invocation write for new read tools and explicit scope',()=>{
 const source=readFileSync(new URL('../src/mcp.mjs',import.meta.url),'utf8');
 assert.match(source,/githubAppGrantBroker=null/);assert.match(source,/get:safeGet/);assert.match(source,/explicitScope\(principal,'github-app:read'\)/);assert.match(source,/receiptRequired:true/);assert.match(source,/INVOCATION_RECEIPT_NOT_PERSISTED/);
});

import {keyGrant,explicitScope} from '../src/agent-access.mjs';
test('explicit read grant is recognized but legacy API key is not elevated',()=>{
 assert.deepEqual(keyGrant({scopes:['github-app:read','builder:read'],expires_in_seconds:120}),{scopes:['github-app:read','builder:read'],expiresIn:120});
 assert.equal(explicitScope({scopes:null},'github-app:read'),false);
 assert.throws(()=>keyGrant({scopes:['github-app:write'],expires_in_seconds:120}));
});
