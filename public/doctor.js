import {doctorReport,reportText} from './doctor-report.mjs';
let activeReport=null,requestVersion=0;
const $=id=>document.getElementById(id),el=(tag,text)=>{const x=document.createElement(tag);x.textContent=String(text??'');return x;};
async function diagnose(slug){
 const version=++requestVersion;activeReport=null;$('doctor-export-status').textContent='';
 $('doctor-result').hidden=true;$('doctor-status').textContent='Reading actual published metadata and invocation receipts…';
 if(!/^[a-z][a-z0-9-]{2,48}$/.test(slug)){$('doctor-status').textContent='Enter a valid server slug.';return;}
 try{
  const r=await fetch('/api/doctor/'+encodeURIComponent(slug),{cache:'no-store'});
  const d=await r.json();if(version!==requestVersion)return;
  if(!r.ok)throw Error(d.error||('HTTP '+r.status));
  $('doctor-outcome').textContent=d.assessment.replaceAll('_',' ').toUpperCase();
  $('doctor-observations').textContent='Past 30 days: '+d.observations.recorded_calls+' recorded calls; '+d.observations.recorded_successes+' successes; '+d.observations.recorded_failures+' failures; p95 '+(d.observations.p95_ms??'not available')+' ms. These may include test traffic.';
  const checks=$('doctor-checks');checks.replaceChildren();
  for(const c of d.checks){const card=el('div','');card.append(el('strong',(c.status==='pass'?'PASS':'ATTENTION')+' · '+c.id.replaceAll('_',' ')),el('small',c.detail));checks.append(card);}
  const recs=$('doctor-recommendations');recs.replaceChildren();
  for(const t of d.recommendations)recs.append(el('li',t));
  $('doctor-boundary').textContent=d.boundary;
  $('doctor-install').href='/connect?server='+encodeURIComponent(slug);
  $('doctor-passport').href='/passport?server='+encodeURIComponent(slug);
  $('doctor-status').textContent='Diagnosis generated from real published state and recorded events.';
  activeReport=doctorReport(d);$('doctor-generated').textContent='Report generated: '+activeReport.generated_at+' · Live links refresh the observations.';
  $('doctor-result').hidden=false;
 }catch(e){if(version!==requestVersion)return;$('doctor-status').textContent='Diagnostic unavailable: '+e.message;}
}
$('doctor-form').addEventListener('submit',e=>{e.preventDefault();const slug=$('doctor-slug').value.trim().toLowerCase();history.replaceState(null,'','?server='+encodeURIComponent(slug));diagnose(slug);});
const slug=new URLSearchParams(location.search).get('server')||'';if(slug){$('doctor-slug').value=slug;diagnose(slug);}
async function copyReportValue(value){try{await navigator.clipboard.writeText(value);$('doctor-export-status').textContent='Copied.';}catch{$('doctor-export-status').textContent='Clipboard unavailable. Use Download JSON report instead.';}}
$('doctor-copy').addEventListener('click',()=>{if(activeReport)void copyReportValue(reportText(activeReport));});
$('doctor-share').addEventListener('click',()=>{if(activeReport)void copyReportValue(activeReport.report_url);});
$('doctor-download').addEventListener('click',()=>{if(!activeReport)return;const blob=new Blob([JSON.stringify(activeReport,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='mcp-doctor-'+activeReport.slug+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('doctor-export-status').textContent='Report download requested.';});

let externalReport=null;
$('external-inspection-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=e.target.querySelector('button');if(button.disabled)return;button.disabled=true;externalReport=null;$('external-inspection-result').hidden=true;$('external-inspection-status').textContent='Negotiating protocol and listing advertised tools…';
 try{
  const response=await fetch('/api/doctor/external',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:$('external-inspection-url').value.trim()}),signal:AbortSignal.timeout(35000)});
  if(response.status===401)throw Error('Sign in to inspect a public endpoint.');
  const data=await response.json();if(!response.ok)throw Error(data.error||'Inspection unavailable');
  externalReport=data;const metrics=$('external-inspection-metrics');metrics.replaceChildren();
  const rows=[['Discovery',data.status],['Requested protocol',data.negotiation?.requested||'not observed'],['Negotiated protocol',data.negotiation?.negotiated||'not observed'],['Elapsed milliseconds',data.elapsed_ms],['Advertised tools',data.metrics?.tool_count],['Definition bytes',data.metrics?.definition_bytes],['Schema property occurrences',data.metrics?.schema_property_occurrences],['Schema depth',data.metrics?.schema_max_json_depth],['Missing descriptions',data.metrics?.missing_descriptions],['Compatible annotated read candidates',data.metrics?.foundry_compatible_read_candidates],['Error',data.error_code],['Execution','Not performed']];
  for(const [label,value] of rows){metrics.append(el('dt',label),el('dd',value??'not observed'))}
  $('external-inspection-remedies').replaceChildren(...data.recommendations.map(t=>el('li',t)));
  $('external-inspection-status').textContent='Inspection completed. This is Foundry-observed metadata, not independent certification or verified upstream execution.';
  $('external-inspection-result').hidden=false;
 }catch(e){$('external-inspection-status').textContent=e.message}finally{button.disabled=false}
});
$('external-inspection-download').onclick=()=>{if(!externalReport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(externalReport,null,2)+'\n'],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='foundry-mcp-inspection.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
