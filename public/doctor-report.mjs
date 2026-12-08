// Browser-local projection of the already-public Doctor API; no owner data or credentials.
export function doctorReport(data){
 if(data?.kind!=='mcp_doctor'||!(/^[a-z][a-z0-9-]{2,48}$/.test(data.slug)))throw Error('INVALID_PUBLIC_REPORT');
 const str=(x,n=500)=>typeof x==='string'?x.slice(0,n):'';
 const num=x=>Number.isFinite(x)&&x>=0?Math.trunc(x):null;
 const o=data.observations||{};
 return {schema:'mcp_foundry_doctor_report_v1',slug:data.slug,
  generated_at:str(data.generated_at,40),assessment:str(data.assessment,64),
  tool_count:num(data.tool_count),checks:(Array.isArray(data.checks)?data.checks:[]).slice(0,30).map(c=>({id:str(c.id,64),status:str(c.status,24),detail:str(c.detail)})),
  observations:{window:str(o.window,64),recorded_calls:num(o.recorded_calls),recorded_successes:num(o.recorded_successes),recorded_failures:num(o.recorded_failures),p95_ms:num(o.p95_ms),last_recorded_success_at:str(o.last_recorded_success_at,40),errors:(Array.isArray(o.errors)?o.errors:[]).slice(0,8).map(e=>({code:str(e.code,64),count:num(e.count)}))},
  recommendations:(Array.isArray(data.recommendations)?data.recommendations:[]).slice(0,10).map(t=>str(t)),
  boundary:str(data.boundary,800),report_url:'https://mcp.noetfield.com/doctor?server='+encodeURIComponent(data.slug),
  evidence_note:'Snapshot of public published-definition checks and recorded events; not independent host acceptance, uptime certification or customer evidence.'};
}
export function reportText(r){
 const o=r.observations;
 return ['MCP Foundry — MCP Doctor',r.slug+' · '+r.assessment,'Generated: '+r.generated_at,
  'Observed calls: '+(o.recorded_calls??'n/a')+'; successes: '+(o.recorded_successes??'n/a')+'; failures: '+(o.recorded_failures??'n/a')+'; p95 ms: '+(o.p95_ms??'n/a'),
  ...r.checks.map(c=>c.status.toUpperCase()+' '+c.id+': '+c.detail),
  ...r.recommendations.map(t=>'Next: '+t),r.boundary,r.evidence_note,'Reopen (fresh observations): '+r.report_url].join('\n');
}
