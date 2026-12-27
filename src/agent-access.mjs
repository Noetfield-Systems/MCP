export const AGENT_SCOPES=Object.freeze(['builder:read','builder:write','managed:invoke','judgeme:invoke','google-workspace:read','head-agent:rehearsal']);
export const writeScope=(serverId,toolName)=>'managed:write:'+serverId+':'+toolName;
export const explicitScope=(p,s)=>Array.isArray(p?.scopes)&&p.scopes.includes(s);
export const externalOperationScope=(sourceId,toolName)=>'external:read:'+sourceId+':'+toolName;
export const externalOperationGrant=s=>typeof s==='string'&&/^external:read:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,64}$/.test(s);
export function operationGrant(s){return typeof s==='string'&&/^(?:managed:write:[0-9a-f-]{36}:[a-z][a-z0-9_]{1,59}|studio:server:(?:read|edit|publish|unpublish):[0-9a-f-]{36})$/.test(s);}
export function allows(p,s){return !!p&&(p.scopes==null||p.scopes.includes(s));}
export function keyGrant(body={}){
 const {scopes,expires_in_seconds:seconds}=body;
 if(scopes===undefined&&seconds===undefined)return {scopes:null,expiresIn:null};
 if(!Array.isArray(scopes)||!scopes.length||scopes.some(s=>!AGENT_SCOPES.includes(s)&&!operationGrant(s)&&!externalOperationGrant(s)))throw Error('INVALID_KEY_SCOPES');
 const external=scopes.some(externalOperationGrant);
 if(external&&scopes.length!==1)throw Error('INVALID_KEY_SCOPES');
 const expiry=seconds===undefined?(external?3600:604800):seconds;
 if(!Number.isInteger(expiry)||expiry<1||expiry>(external?86400:2592000))throw Error('INVALID_KEY_EXPIRY');
 return {scopes:[...new Set(scopes)],expiresIn:expiry};
}
export function builderScope(name){
 if(['list_my_servers','get_server_usage','test_readonly_tool','inspect_owned_server','get_mcp_doctor_report','get_client_invocation_receipt','validate_server'].includes(name))return 'builder:read';
 if(['create_server','update_server','update_server_tool','add_readonly_tool','import_openapi','publish_server','run_mcp_verification_checks','accept_mcp_contract_baseline'].includes(name))return 'builder:write';
 throw Error('UNCLASSIFIED_BUILDER_TOOL');
}
export function bearerValue(h){return typeof h==='string'&&/^Bearer fdy_[A-Za-z0-9_-]+$/i.test(h)&&h.length<=512?h.slice(7):null;}
