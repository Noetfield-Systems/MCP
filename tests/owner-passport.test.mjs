import test from 'node:test';
import assert from 'node:assert/strict';
import {definitionHash,ownerPassport} from '../src/owner-passport.mjs';
const tool={name:'get_record',method:'GET',url:'https://api.example.com/record',params:[{name:'id',type:'string',required:true,in:'query'}]};
const server={id:'server',name:'Example',status:'published',visibility:'private',published_revision:3,published_snapshot:{tools:[tool]},has_unpublished_changes:true};
const now=Date.parse('2026-12-08T00:00:00Z');
const read={id:'receipt',tool_name:tool.name,outcome:'passed',definition_hash:definitionHash(tool),created_at:'2026-12-07T00:00:00Z',schema_hash:'a',baseline_hash:'a',auth_binding:'oauth'};
test('owner Passport binds observed evidence to the published definition rather than edited draft',()=>{
 const report=ownerPassport(server,[{...tool,url:'https://other.example.com/changed'}],[read],[],null,'oauth',now);
 assert.equal(report.schema,'foundry.integration-passport.v2');assert.equal(report.server.revision,3);assert.equal(report.capabilities[0].owner_read_check.status,'fresh_pass');assert.equal(report.independent_host_compatibility,'not_established');assert.equal(report.authorization.permission_grant_verified,false);
 assert.ok(!JSON.stringify(report).includes('https://api.example.com'));assert.equal(definitionHash({...tool,params:[{in:'query',required:true,type:'string',name:'id'}]}),definitionHash(tool));
});
test('legacy, stale, failed and changed receipt evidence never becomes a fresh pass',()=>{
 const cases=[[{...read,definition_hash:null},'unbound_legacy'],[{...read,created_at:'2026-11-01T00:00:00Z'},'stale'],[{...read,outcome:'failed'},'failed'],[{...read,drift:true},'contract_changed'],[{...read,definition_hash:'changed'},'definition_changed']];
 for(const [r,expected] of cases)assert.equal(ownerPassport(server,[],[r],[],null,'none',now).capabilities[0].owner_read_check.status,expected);
 const report=ownerPassport(server,[],[],[{tool_name:tool.name,receipt_id:'write',state:'verified',receipt:{verified:true,definition_hash:definitionHash(tool),readback_hash:'proof'}}],{baseline_signature:{hash:'a'},last_sha256:'b',checked_at:read.created_at,drift_observations:1},'oauth',now);
 assert.equal(report.capabilities[0].managed_write.independent_readback,true);assert.equal(report.capabilities[0].managed_write.definition_match,'matches');assert.equal(report.api_contract_watch.status,'changed');
});

test('fresh read evidence does not transfer across authentication binding changes',()=>{
 for(const [receipt,binding,expected] of [
  [read,'none','auth_binding_changed'],
  [read,'upstream_key','auth_binding_changed'],
  [{...read,auth_binding:null},'oauth','auth_binding_unbound'],
  [{...read,auth_binding:'conflicting'},'conflicting','auth_binding_conflict'],
  [read,'oauth','fresh_pass']
 ])assert.equal(ownerPassport(server,[],[receipt],[],null,binding,now).capabilities[0].owner_read_check.status,expected);
 const report=ownerPassport(server,[],[read],[],null,'oauth',now);
 assert.equal(report.authorization.permission_grant_verified,false);
 assert.match(report.evidence_policy.meaning,/matching configured class only/);
});
