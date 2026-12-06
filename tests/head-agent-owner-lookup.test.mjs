import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupHeadOwner} from '../src/head-agent-owner-lookup.mjs';
const env={HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT:'123456789012345678901',HEAD_AGENT_OWNER_LOOKUP_EMAIL:'founder@example.invalid'};
test('only an exact verified Google link yields one nonsecret account ID',async()=>{
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 assert.deepEqual(await lookupHeadOwner(async(sql,args)=>{assert.match(sql,/i\.provider='google'/);assert.match(sql,/a\.email_verified_at IS NOT NULL/);assert.deepEqual(args,[env.HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT,env.HEAD_AGENT_OWNER_LOOKUP_EMAIL]);return {rows:[{id}]};},env),{status:'VERIFIED_GOOGLE_LINK',account_id:id});
 assert.deepEqual(await lookupHeadOwner(async()=>({rows:[]}),env),{status:'NO_VERIFIED_MATCH'});
 assert.deepEqual(await lookupHeadOwner(async()=>({rows:[{id},{id}]}),env),{status:'AMBIGUOUS'});
});
