// Disposable SQLite backup/restore drill for the Cloudflare DO store.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,copyFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(tmpdir(),'fdy-drill-'));
try{
 const src=path.join(dir,'source.db'),backup=path.join(dir,'backup.db'),restored=path.join(dir,'restored.db');
 process.env.FOUNDRY_DB_FILE=src;
 const {initDb,q}=await import('../src/db.mjs');
 await initDb();
 const account=randomUUID(),server=randomUUID(),tool=randomUUID();
 await q('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3)',[account,'restore-fixture@foundry.invalid','ci-never-real-auth']);
 await q("INSERT INTO servers(id,owner_id,slug,name,status,published_snapshot,published_revision) VALUES($1,$2,$3,$4,'published',$5::jsonb,1)",[server,account,'ci-restore','CI restoration fixture',JSON.stringify({tools:[]})]);
 await q('INSERT INTO tools(id,server_id,name,description,url) VALUES($1,$2,$3,$4,$5)',[tool,server,'source_checked_item','CI fixture','https://example.org/api/items']);
 await copyFile(src,backup);
 await copyFile(backup,restored);
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(restored,{readOnly:true});
 const rows=db.prepare('SELECT s.slug,t.name FROM servers s JOIN tools t ON t.server_id=s.id').all();
 assert.equal(rows.length,1);assert.equal(rows[0].slug,'ci-restore');
 const tables=db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table'").get().n;
 assert.ok(tables>=40,'schema tables restored: '+tables);
 const sha=createHash('sha256').update(await readFile(backup)).digest('hex');
 console.log(JSON.stringify({event:'sqlite_restore_drill_pass',tables,backup_sha256:sha}));
}finally{await rm(dir,{recursive:true,force:true});}
