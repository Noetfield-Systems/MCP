import {test} from 'node:test';
import assert from 'node:assert/strict';
import {doctorReport,reportText} from '../public/doctor-report.mjs';
import {integrationDoctor} from '../src/launch-intelligence.mjs';
test('public doctor report can be reopened and exports only public evidence',()=>{
 const d=integrationDoctor({slug:'public-fixture',status:'published',visibility:'public',published_revision:1,published_snapshot:{tools:[{name:'read',method:'GET',params:[],url:'https://example.com/?secret=DO_NOT_EXPORT'}]}},{calls:0});
 const r=doctorReport({...d,private_token:'DO_NOT_EXPORT',observations:{...d.observations,raw_request:'DO_NOT_EXPORT'}});
 assert.equal(r.report_url,'https://mcp.noetfield.com/doctor?server=public-fixture');
 assert.equal(r.observations.recorded_calls,0);assert.equal(r.observations.p95_ms,null);
 assert.doesNotMatch(JSON.stringify(r),/DO_NOT_EXPORT/);
 assert.match(reportText(r),/not independent host acceptance/);
 assert.match(reportText(r),/Reopen \(fresh observations\)/);
});
test('invalid report identities rejected',()=>{for(const slug of ['../private','https://example.com','x'])assert.throws(()=>doctorReport({kind:'mcp_doctor',slug}),/INVALID_PUBLIC_REPORT/);});
