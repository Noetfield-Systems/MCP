import {createHash} from 'node:crypto';
import {openRemote,endpointURL,externalCatalog} from './external-mcp.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function catalogObservations(catalog){
 const definitions=catalog.map(t=>({name:t.name,description:t.description||'',inputSchema:t.inputSchema}));
 const shapeGroups=new Map();let properties=0,maxDepth=0,missingDescriptions=0,shortDescriptions=0;
 function walk(v,depth=0){if(depth>32||!v||typeof v!=='object')return;maxDepth=Math.max(depth,maxDepth);if(v.properties&&typeof v.properties==='object'&&!Array.isArray(v.properties))properties+=Object.keys(v.properties).length;for(const x of Object.values(v))walk(x,depth+1)}
 for(const t of definitions){
  walk(t.inputSchema);if(!t.description.trim())missingDescriptions++;else if(t.description.trim().length<25)shortDescriptions++;
  const key=sha([t.description,t.inputSchema]);const group=shapeGroups.get(key)||[];group.push(t.name);shapeGroups.set(key,group);
 }
 let compatible=null,compatibility_error=null;try{compatible=externalCatalog(catalog).length}catch{compatibility_error='CATALOG_OUTSIDE_CURRENT_IMPORT_BOUNDS'}
 return {tool_count:catalog.length,definition_bytes:Buffer.byteLength(JSON.stringify(definitions)),definition_sha256:sha(definitions),schema_property_occurrences:properties,schema_max_json_depth:maxDepth,missing_descriptions:missingDescriptions,short_descriptions:shortDescriptions,identical_description_and_schema_groups:[...shapeGroups.values()].filter(v=>v.length>1).map(v=>v.length),foundry_compatible_read_candidates:compatible,compatibility_error,description_quality_note:'Length and exact duplicates are mechanical indicators, not semantic quality or proof of redundancy.'};
}
export async function inspectMcp(endpoint,{open=openRemote,token=null}={}){
 const url=endpointURL(endpoint);const start=Date.now();let remote;
 try{
  remote=await open(url.href,token,AbortSignal.timeout(25000),{inspectOnly:true});
  const metrics=catalogObservations(remote.catalog);
  return {schema:'foundry.mcp-inspection.v1',observed_at:new Date().toISOString(),endpoint:url.href,status:'catalog_observed',negotiation:remote.negotiation,elapsed_ms:Date.now()-start,metrics,execution:'not_performed',independent_certification:false};
 }catch(e){
  const raw=String(e?.message||''),n=e?.negotiation;
  const protocol=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
  const status=v=>Number.isInteger(v)&&v>=100&&v<=599?v:null;
  const negotiation=n?{requested:protocol(n.requested),negotiated:protocol(n.negotiated),http_status:status(n.http_status),catalog_http_status:status(n.catalog_http_status)}:null;
  const http=negotiation?.catalog_http_status||negotiation?.http_status;
  const code=[401,403].includes(http)||/\b(401|403)\b/.test(raw)?'AUTHENTICATION_OR_ACCESS_REQUIRED':http===429||/\b429\b/.test(raw)?'RATE_LIMIT':http===404||/\b404\b/.test(raw)?'ENDPOINT_NOT_FOUND':/timeout|aborted/i.test(raw)?'TIMEOUT':raw==='EXTERNAL_DISCOVERY_FAILED'?'NEGOTIATION_OR_DISCOVERY_FAILED':/^[A-Z_0-9]{3,100}$/.test(raw)?raw:'NEGOTIATION_OR_DISCOVERY_FAILED';
  return {schema:'foundry.mcp-inspection.v1',observed_at:new Date().toISOString(),endpoint:url.href,status:'catalog_not_observed',negotiation,error_code:code,elapsed_ms:Date.now()-start,metrics:null,execution:'not_performed',independent_certification:false};
 }finally{await remote?.close()}
}
export function inspectionRemedies(report){
 if(report.status==='catalog_observed'){
  const m=report.metrics;return [...(m.missing_descriptions?['Add task-specific descriptions to undocumented operations; verify task selection before changing exposure.']:[]),...(m.identical_description_and_schema_groups.length?['Inspect identical definitions against actual tasks; do not remove operations based on schema similarity alone.']:[]),...(m.compatibility_error||m.foundry_compatible_read_candidates<m.tool_count?['Review unsupported schemas and explicit operation authority in Integration Engineer. This is a Foundry import limitation, not a server defect.']:[]),'Connect the source with authorized credentials and execute a selected task to establish outcome evidence.'];
 }
 return [report.error_code==='AUTHENTICATION_OR_ACCESS_REQUIRED'?'Connect using the provider’s documented authorization flow. Authentication is not a defect.':report.error_code==='RATE_LIMIT'?'Respect the provider rate limit; retry only after its documented interval.':report.error_code==='ENDPOINT_NOT_FOUND'?'Check the provider’s current documented endpoint and transport. Do not assume a legacy URL is broken until verified.':'Review the documented endpoint, supported transport and network reachability; rerun bounded discovery.'];
}
