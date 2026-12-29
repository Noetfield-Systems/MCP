import test from 'node:test';
import assert from 'node:assert/strict';

// Real current database translation/driver, not a provider or mock query.
process.env.FOUNDRY_DB_FILE=':memory:';
const {q}=await import('../src/db.mjs');
const {initManagedInference,managedQuota,reserveManagedTurn,MANAGED_DAILY_TURNS,MANAGED_ACCOUNT_DAILY_TURNS}=await import('../src/managed-inference.mjs');

test('current SQLite quota counts legacy timestamp rows, exact owner keys and one UTC day atomically',async()=>{
 await initManagedInference();
 const {rows:[calendar]}=await q("SELECT date('now') AS today,date('now','-1 day') AS yesterday,strftime('%Y-%m-%dT%H:%M:%fZ','now','start of day','+1 day') AS reset_at");
 const owner='fixture.owner.with.dot',legacy=calendar.today+'T00:00:00.001Z';
 await q('INSERT INTO chat_managed_daily(day,turns,owners) VALUES($1,$2,$3)',[legacy,2,{[owner]:2}]);
 await q('INSERT INTO chat_managed_daily(day,turns,owners) VALUES($1,$2,$3)',[calendar.yesterday+'T12:00:00.002Z',100,{[owner]:100}]);
 const snapshot=await managedQuota(owner);
 assert.equal(snapshot.remaining,1);
 assert.equal(snapshot.account_remaining,MANAGED_ACCOUNT_DAILY_TURNS-2);
 assert.equal(snapshot.resets_at,calendar.reset_at);
 assert.ok(snapshot.retry_after_seconds>0&&snapshot.retry_after_seconds<=86401);
 const concurrent=await Promise.allSettled(Array.from({length:8},()=>reserveManagedTurn(owner)));
 assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(concurrent.filter(x=>x.status==='rejected').every(x=>x.reason.message==='MANAGED_DAILY_LIMIT'));
 assert.equal((await managedQuota(owner)).remaining,0);
 // Distinct users still share the same daily pool; all simultaneous requests
 // atomically respect the exact global limit including the old rows.
 const others=await Promise.allSettled(Array.from({length:18},(_,i)=>reserveManagedTurn('other-'+i)));
 assert.equal(others.filter(x=>x.status==='fulfilled').length,MANAGED_DAILY_TURNS-MANAGED_ACCOUNT_DAILY_TURNS);
 const blocked=await managedQuota('fresh-owner');
 assert.equal(blocked.remaining,0);
 assert.equal(blocked.reason,'shared_capacity');
 await assert.rejects(()=>reserveManagedTurn('fresh-owner'),/MANAGED_DAILY_LIMIT/);
 const {rows}=await q('SELECT day,turns,owners FROM chat_managed_daily ORDER BY day');
 assert.equal(rows.length,3);
 assert.deepEqual(rows.find(x=>x.day===legacy),{day:legacy,turns:2,owners:{[owner]:2}});
 assert.equal(rows.find(x=>x.day===calendar.today).turns,MANAGED_DAILY_TURNS-2);
 assert.equal(rows.find(x=>x.day===calendar.yesterday+'T12:00:00.002Z').turns,100);
 // Operational acceptance remains separate; no quota carryover or hidden
 // provider request occurs in this test.
 assert.equal((await managedQuota(owner,undefined,'acceptance')).remaining,1);
 await reserveManagedTurn(owner,undefined,'acceptance');
 await assert.rejects(()=>reserveManagedTurn(owner,undefined,'acceptance'),/MANAGED_DAILY_LIMIT/);
 assert.equal((await managedQuota('other',undefined,'customer')).remaining,0);
});
