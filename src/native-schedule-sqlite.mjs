// Current Foundry DO SQLite: PostgreSQL DML CTE and SKIP LOCKED are not
// supported. The caller owns an existing synchronous storage transaction.
// No external request, new queue, separate ledger or financial action.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validScheduleAdmission=(run,lease)=>typeof run==='string'&&uuid.test(run)&&typeof lease==='string'&&uuid.test(lease)&&run!==lease;
export function admitNativeSchedule(exec,run,lease){
 if(!validScheduleAdmission(run,lease))throw Error('INVALID_SCHEDULE_ADMISSION');
 const c=exec(`SELECT t.id,t.owner_id,t.workflow_id,t.next_at,t.interval_minutes,w.name,w.nodes,w.version
 FROM native_workflow_triggers t JOIN native_workflows w ON w.id=t.workflow_id AND w.owner_id=t.owner_id
 WHERE t.enabled=1 AND t.kind='schedule' AND t.next_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 AND NOT EXISTS(SELECT 1 FROM native_workflow_runs r WHERE r.owner_id=t.owner_id AND r.status='running')
 ORDER BY t.next_at,t.id LIMIT 1`,[])[0];
 if(!c)return null;
 if(!Number.isInteger(c.interval_minutes)||c.interval_minutes<5||c.interval_minutes>1440||
    typeof c.next_at!=='string'||!Number.isFinite(Date.parse(c.next_at)))throw Error('INVALID_SCHEDULE_DEADLINE');
 const nodes=typeof c.nodes==='string'?JSON.parse(c.nodes):c.nodes;
 if(!Array.isArray(nodes)||typeof c.name!=='string'||!Number.isInteger(c.version))throw Error('INVALID_SCHEDULE_DEFINITION');
 const definition=JSON.stringify({name:c.name,nodes});
 const inserted=exec(`INSERT INTO native_workflow_runs
 (id,owner_id,workflow_id,workflow_version,definition,status,lease_id,trigger_id,trigger_event)
 VALUES(?,?,?,?,?,'running',?,?,?) ON CONFLICT DO NOTHING RETURNING id,owner_id,definition,trigger_id`,
 [run,c.owner_id,c.workflow_id,c.version,definition,lease,c.id,c.next_at])[0];
 if(!inserted){
  // Existing exact event already admitted under the old path: never replay
  // its effect. Only repair that trigger's deadline when the receipt matches
  // the exact owner, workflow and event. Busy/unrelated conflicts stay due.
  const prior=exec('SELECT owner_id,workflow_id,trigger_id,trigger_event FROM native_workflow_runs WHERE trigger_id=? AND trigger_event=?',[c.id,c.next_at])[0];
  if(!prior||prior.owner_id!==c.owner_id||prior.workflow_id!==c.workflow_id||prior.trigger_id!==c.id||prior.trigger_event!==c.next_at)return null;
 }
 const advanced=exec(`UPDATE native_workflow_triggers SET next_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','+'||interval_minutes||' minutes')
 WHERE id=? AND owner_id=? AND workflow_id=? AND next_at=? AND kind='schedule' AND enabled=1 RETURNING id`,
 [c.id,c.owner_id,c.workflow_id,c.next_at]);
 if(advanced.length!==1||advanced[0].id!==c.id)throw Error('SCHEDULE_DEADLINE_NOT_ADVANCED');
 return inserted?{id:inserted.id,owner_id:inserted.owner_id,definition:JSON.parse(inserted.definition),trigger_id:inserted.trigger_id}:null;
}
