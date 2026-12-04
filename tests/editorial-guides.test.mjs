import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../public/'+p,import.meta.url),'utf8');
test('editorial guide is discoverable and connects to existing buyer journeys',()=>{for(const p of ['solutions.html','blueprints.html'])assert.match(read(p),/href="\/playbooks"/);assert.match(read('playbooks.html'),/href="\/api-to-agent"/);assert.match(read('api-to-agent.html'),/href="\/readiness"/);assert.match(read('api-to-agent.html'),/href="\/solutions"/);assert.match(read('sitemap.xml'),/\/api-to-agent<\/loc>/);assert.match(read('playbooks.css'),/EB Garamond/);assert.match(read('playbooks.css'),/@media print/);assert.equal((read('api-to-agent.html').match(/id="chapter-\d+"/g)||[]).length,7);assert.match(read('playbooks.js'),/application\/pdf/);assert.match(read('api-to-agent.html'),/name="delivery_consent"/);assert.match(read('api-to-agent.html'),/name="marketing_consent"/);});
