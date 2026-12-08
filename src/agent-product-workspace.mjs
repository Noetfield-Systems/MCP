// Account-scoped Agent workspace, using the existing Foundry database and public product operations.
export const AGENT_OPERATIONS=Object.freeze({lead:Object.freeze(['company_intelligence_scanner','hiring_intelligence','resolve_business_identity','understand_company','research_company','discover_stuck_signals','discover_demand','discover_economic_signals','discover_companies','discover_opportunities','discover_repository_signals','assess_opportunity','rank_opportunities']),sales:Object.freeze(['recommend_from_signal','recommend_offer','prepare_proposal','prepare_inquiry_reply','classify_reply'])});
const origins={lead:'https://lead-agent.noetfield.com',sales:'https://sales-agent.noetfield.com'};
export function allowedAgentOperation(entitlements,product,operation){
 return Object.hasOwn(AGENT_OPERATIONS,product)&&!!entitlements?.[product]&&AGENT_OPERATIONS[product].includes(operation);
}
export async function runAgentOperation({product,operation,args,fetcher=fetch}){
 if(!Object.hasOwn(AGENT_OPERATIONS,product)||!AGENT_OPERATIONS[product].includes(operation)||!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16000)throw Error('INVALID_AGENT_REQUEST');
 // This invokes public research/draft endpoints, not external send or payment.
 const r=await fetcher(origins[product]+'/api/run',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({tool:operation,arguments:args}),signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('AGENT_UPSTREAM_'+r.status);
 const data=await r.json();if(!data||typeof data!=='object'||Array.isArray(data)||data.ok===false||data.error||data.isError===true||JSON.stringify(data).length>500000)throw Error('INVALID_AGENT_RESPONSE');return data;
}

// Product-specific usage is counted in the existing private run history.
// Launch defaults are bounded policy, not a measured unit-economics claim.
export const AGENT_MONTHLY_LIMITS=Object.freeze({starter:300,professional:1000,business:3000});
export function agentMonthlyLimit(tier){if(!Object.hasOwn(AGENT_MONTHLY_LIMITS,tier))throw Error('INVALID_AGENT_TIER');return AGENT_MONTHLY_LIMITS[tier]}
const monthStart="(date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')";
export async function agentWorkspaceUsage(query,accountId,product,tier){
 const limit=agentMonthlyLimit(tier);
 const {rows}=await query(`SELECT count(*) FILTER (WHERE status='completed')::int AS completed,count(*) FILTER (WHERE status='running' AND created_at>now()-interval '5 minutes')::int AS running,((date_trunc('month',now() AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC') AS resets_at FROM agent_workspace_runs WHERE account_id=$1 AND product=$2 AND created_at>=${monthStart}`,[accountId,product]);
 const row=rows[0];return {successful_calls_this_month:row.completed,inflight_calls:row.running,monthly_limit:limit,remaining_calls:Math.max(0,limit-row.completed-row.running),resets_at:row.resets_at};
}
export async function reserveAgentWorkspaceRun(pool,accountId,product,tier,operation){
 const db=await pool.connect();let inTransaction=false;
 try{
  await db.query('BEGIN');inTransaction=true;
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['agent-workspace:'+accountId+':'+product]);
  // Crashed requests cannot reserve capacity indefinitely. A late completion
  // must still match the running state and the same five-minute lease.
  await db.query("UPDATE agent_workspace_runs SET status='failed',completed_at=now() WHERE account_id=$1 AND product=$2 AND status='running' AND created_at<=now()-interval '5 minutes'",[accountId,product]);
  const usage=await agentWorkspaceUsage(db.query.bind(db),accountId,product,tier);
  if(usage.remaining_calls===0){const e=Error('AGENT_MONTHLY_LIMIT');e.code='AGENT_MONTHLY_LIMIT';e.usage=usage;throw e}
  const id=(await db.query("INSERT INTO agent_workspace_runs(account_id,product,operation,status) VALUES($1,$2,$3,'running') RETURNING id",[accountId,product,operation])).rows[0].id;
  await db.query('COMMIT');inTransaction=false;return id;
 }catch(e){if(inTransaction)await db.query('ROLLBACK');throw e}finally{db.release()}
}
