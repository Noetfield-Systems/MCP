import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/solutions.html',import.meta.url),'utf8');
test('engineering portfolio keeps existing delivery and evidence paths',()=>{
 assert.match(html,/id="engineering"/);
 assert.match(html,/href="#engineering"/);
 for(const path of ['/#implementation','/developers','/explore','/?starter=world_bank_countries#studio','/doctor','/connect','/collaborate?track=agency_partner','/commerce','/readiness']){
  assert.ok(html.includes('href="'+path+'"'),path);
 }
 assert.match(html,/not third-party customer case studies, certifications or provider endorsements/);
 assert.match(html,/https:\/\/buy\.stripe\.com\/5kQ7sMaLm81SeWSfPu1Nu0j/);
});
