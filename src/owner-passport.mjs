import {createHash} from 'node:crypto';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
export function definitionHash(t){return createHash('sha256').update(canonical({name:t.name,method:t.method||'GET',url:t.url,params:t.params||[],write_policy:t.write_policy||null})).digest('hex')}
const at=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const freshnessMs=7*86400000;
const classify=(receipt,hash,now,authBinding)=>{
 if(!receipt)return {status:'not_tested'};
 const observed=at(receipt.created_at),expires=observed?new Date(Date.parse(observed)+freshnessMs).toISOString():null;
 let status=!receipt.definition_hash?'unbound_legacy':receipt.definition_hash!==hash?'definition_changed':receipt.outcome!=='passed'?'failed':receipt.drift?'contract_changed':!expires||Date.parse(expires)<=now?'stale':!receipt.auth_binding?'auth_binding_unbound':receipt.auth_binding!==authBinding?'auth_binding_changed':authBinding==='conflicting'?'auth_binding_conflict':'fresh_pass';
 return {status,receipt_id:receipt.id,observed_at:observed,expires_at:expires,response_schema_hash:receipt.schema_hash||null,baseline_hash:receipt.baseline_hash||null,definition_hash:receipt.definition_hash||null,auth_binding:receipt.auth_binding||null,error_code:receipt.error_code||null};
};
export function ownerPassport(server,tools,checks,writes,source,authBinding,now=Date.now()){
 const published=server.status==='published'&&Array.isArray(server.published_snapshot?.tools),definitions=published?server.published_snapshot.tools:tools;
 const capability=definitions.map(t=>{
  const hash=definitionHash(t),r=checks.find(x=>x.tool_name===t.name);
  const w=writes.find(x=>x.tool_name===t.name);
  return {name:t.name,method:t.method||'GET',input_parameters:t.params||[],definition_sha256:hash,
   owner_read_check:classify(r,hash,now,authBinding),
   managed_write:w?{receipt_id:w.receipt_id,state:w.state,observed_at:at(w.updated_at),independent_readback:w.state==='verified'&&w.receipt?.verified===true,definition_match:w.receipt?.definition_hash===hash?'matches':w.receipt?.definition_hash?'changed':'unbound_legacy',readback_sha256:w.receipt?.readback_hash||null}:null};
 });
 return {schema:'foundry.integration-passport.v2',generated_at:new Date(now).toISOString(),scope:'owner_only',server:{id:server.id,name:server.name,visibility:server.visibility,definition:published?'published':'draft',revision:published?server.published_revision:null,draft_differs:!!server.has_unpublished_changes},capabilities:capability,
  evidence_policy:{read_check_freshness_days:7,meaning:'Observational freshness, not a publication or sales gate. Owner checks do not prove independent host installation or continuity of an individual credential; matching auth binding means matching configured class only.'},
  authorization:{binding:authBinding,permission_grant_verified:false,note:'Configured binding is not proof of provider consent or external permission. No token or credential value included.'},
  api_contract_watch:source?{baseline_sha256:source.baseline_signature?.hash||null,last_sha256:source.last_sha256,checked_at:at(source.checked_at),drift_observations:source.drift_observations,status:source.baseline_signature?.hash===source.last_sha256?'matches_baseline':'changed'}:null,
  independent_host_compatibility:'not_established',signature:'not_signed'};
}
