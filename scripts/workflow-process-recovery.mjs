import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {q,pool} from '../src/db.mjs';
import {initWorkflows,executeReceipt,recoverExpiredWorkflow} from '../src/native-workflows.mjs';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
if(process.argv[2]==='worker'){
 const [owner,run,lease]=process.argv.slice(3);
 const row=(await q('SELECT definition FROM native_workflow_runs WHERE id=$1 AND owner_id=$2 AND lease_id=$3',[run,owner,lease])).rows[0];
 assert.ok(row);
 await executeReceipt({owner,run,lease,definition:row.definition,event:(kind,step)=>{
  // Stop the actual worker process synchronously after its first deterministic node result
  // was committed by production executeReceipt, before it can start the next node.
  if(kind==='step'&&step.node==='read'&&step.status==='succeeded')process.kill(process.pid,'SIGSTOP');
 }});
 await pool.end();process.exit(1); // completion without interruption is failure
}
if(process.env.FOUNDRY_RECOVERY_ISOLATED_DB!=='1'||!process.env.FOUNDRY_DB_FILE?.endsWith('/foundry-recovery.sqlite')||process.env.DATABASE_URL)throw Error('ISOLATED_TEST_DATABASE_REQUIRED');
const owner=randomUUID(),workflow=randomUUID(),run=randomUUID(),oldLease=randomUUID();let child;
try{
 await q('CREATE TABLE IF NOT EXISTS accounts(id uuid PRIMARY KEY)');
 await initWorkflows();
 await q('INSERT INTO accounts(id) VALUES($1)',[owner]);
 const definition={name:'Actual deterministic worker interruption',nodes:[{id:'input',type:'input',label:'Input',value:{query:'weather'}},{id:'read',type:'transform',label:'First result',value:{$ref:'input.query'}},{id:'second',type:'transform',label:'Second result',value:'commerce'},{id:'output',type:'output',label:'Output',value:{first:{$ref:'read'},second:{$ref:'second'}}}]};
 await q('INSERT INTO native_workflows(id,owner_id,name,nodes) VALUES($1,$2,$3,$4::jsonb)',[workflow,owner,definition.name,JSON.stringify(definition.nodes)]);
 await q("INSERT INTO native_workflow_runs(id,owner_id,workflow_id,workflow_version,definition,status,lease_id) VALUES($1,$2,$3,1,$4::jsonb,'running',$5)",[run,owner,workflow,JSON.stringify(definition),oldLease]);
 child=spawn(process.execPath,[fileURLToPath(import.meta.url),'worker',owner,run,oldLease],{stdio:['ignore','inherit','inherit'],env:{PATH:process.env.PATH,FOUNDRY_DB_FILE:process.env.FOUNDRY_DB_FILE,FOUNDRY_RECOVERY_ISOLATED_DB:'1'}});
 const exited=once(child,'exit');let before;
 for(let i=0;i<90;i++){
  before=(await q('SELECT * FROM native_workflow_runs WHERE id=$1',[run])).rows[0];
  if(before.steps.read?.status==='succeeded')break;
  if(child.exitCode!==null)throw Error('WORKER_EXITED_BEFORE_CHECKPOINT');await wait(500);
 }
 assert.equal(before.steps.read?.status,'succeeded');assert.equal(before.steps.read.output,'weather');
 assert.equal(before.status,'running');assert.equal(before.steps.second,undefined);
 const checkpoint=sha(before.steps.read);
 child.kill('SIGKILL');const [,signal]=await exited;assert.equal(signal,'SIGKILL');
 // In the isolated DB advance only this fixture's lease clock instead of
 // sleeping for 120s; actual recovery claim and runner are not mocked.
 await q("UPDATE native_workflow_runs SET expires_at=now()-interval '1 second' WHERE id=$1 AND lease_id=$2",[run,oldLease]);
 await recoverExpiredWorkflow();
 const after=(await q('SELECT * FROM native_workflow_runs WHERE id=$1',[run])).rows[0];
 assert.equal(after.id,run);assert.equal(after.status,'succeeded');assert.equal(after.recovery_attempts,1);
 assert.notEqual(after.lease_id,oldLease);assert.equal(sha(after.steps.read),checkpoint);
 assert.equal(after.steps.second.status,'succeeded');assert.equal(after.output.first,'weather');assert.equal(after.output.second,'commerce');
 const stale=await executeReceipt({owner,run,lease:oldLease,definition,steps:before.steps});
 assert.equal(stale,null);
 const fenced=(await q('SELECT * FROM native_workflow_runs WHERE id=$1',[run])).rows[0];
 assert.equal(fenced.status,'succeeded');assert.equal(sha(fenced.steps.read),checkpoint);assert.equal(fenced.lease_id,after.lease_id);
 // A due schedule uses the same actual executor and atomic admission.
 const schedule=randomUUID();
 await q("INSERT INTO native_workflow_triggers(id,owner_id,workflow_id,kind,interval_minutes,next_at) VALUES($1,$2,$3,'schedule',5,now()-interval '1 second')",[schedule,owner,workflow]);
 await recoverExpiredWorkflow();
 const scheduled=(await q('SELECT id,status,output FROM native_workflow_runs WHERE trigger_id=$1',[schedule])).rows;
 assert.equal(scheduled.length,1);assert.equal(scheduled[0].status,'succeeded');assert.equal(scheduled[0].output.first,'weather');
 await recoverExpiredWorkflow();assert.equal((await q('SELECT count(*)::int AS n FROM native_workflow_runs WHERE trigger_id=$1',[schedule])).rows[0].n,1);
 console.log(JSON.stringify({classification:'ACTUAL_WORKER_SIGKILL_AND_SQLITE_RECOVERY',source_sha:process.env.GITHUB_SHA||null,run_id:run,checkpoint_sha256:checkpoint,same_run:true,deterministic_nodes:true,provider_called:false,completed_node_unchanged:true,lease_rotated:true,stale_worker_denied:true,actual_process_signal:signal,schedule_executed:true,schedule_run_id:scheduled[0].id,duplicate_schedule_denied:true,isolated_ci_database:true,production_process_interrupted:false}));
}finally{if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await q('DELETE FROM accounts WHERE id=$1',[owner]).catch(()=>{});await pool.end()}
