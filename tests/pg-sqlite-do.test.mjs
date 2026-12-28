import test from 'node:test';
import assert from 'node:assert/strict';
import {translate,decodeRow} from '../src/pg-sqlite.mjs';
test('pg SQL translates to DO SQLite dialect',()=>{
 const [a]=translate("SELECT count(*)::int AS n FROM accounts WHERE created_at>now()-interval '7 days' AND email ILIKE $1",['%x%']);
 assert.match(a.sql,/strftime/);assert.match(a.sql,/LIKE \?/);assert.deepEqual(a.args,['%x%']);
 const [b]=translate('SELECT * FROM api_keys WHERE $1=ANY(scopes)',['managed:write']);
 assert.match(b.sql,/json_each\(scopes\)/);
 const [c]=translate("INSERT INTO t(id,params) VALUES($1,$2::jsonb) ON CONFLICT(id) DO UPDATE SET params=EXCLUDED.params RETURNING id",['x',{a:1}]);
 assert.deepEqual(c.args,['x','{"a":1}']);assert.match(c.sql,/RETURNING/);
 const [d]=translate('CREATE TABLE IF NOT EXISTS x(id uuid PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now(),ok boolean NOT NULL DEFAULT false)');
 assert.match(d.sql,/id text/);assert.match(d.sql,/DEFAULT \(strftime/);assert.match(d.sql,/DEFAULT 0/);
 assert.deepEqual(decodeRow({params:'[1,2]',name:'plain'}),{params:[1,2],name:'plain'});
});
test('runtime has no Neon/Postgres dependency',async()=>{
 const {readFileSync}=await import('node:fs');
 const worker=readFileSync(new URL('../cloudflare-runtime.mjs',import.meta.url),'utf8');
 const db=readFileSync(new URL('../src/db.mjs',import.meta.url),'utf8');
 assert.ok(!worker.includes('DATABASE_URL'));assert.ok(!db.includes('DATABASE_URL'));
 assert.ok(worker.includes('/__db/query'));assert.ok(worker.includes('storage.sql'));
});
