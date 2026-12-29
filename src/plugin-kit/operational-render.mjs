// Operational rendering consumes a released UHAIL discovery plus explicit native bindings.
// Native-only entries are never promoted to UHAIL-conformant mutation claims.
const json=x=>JSON.stringify(x,null,2)+'\n';
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const https=x=>typeof x==='string'&&/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[^\s?#\\]*)?(?:#[A-Za-z0-9_-]+)?$/.test(x)&&!x.includes('@');
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const requireThat=(condition,message)=>{if(!condition)throw Error(message)};
const effects=['read','write','financial','delegate'];
const bindings=['bearer_api_key','oidc_workload','oauth2','public'];
const opPattern=/^(GET|POST|PATCH|PUT|DELETE) (\/[-A-Za-z0-9_{}\/]+)$/;
export function renderOperational(d){
 const {discovery:v,legacy,connection:c,nativeOperations:n=[]}=d;
 requireThat(d.schema_version==='0.4.0'&&v.uhailVersion==='2.0.0'&&ident(v.productId)&&bindings.includes(c.kind),'INVALID_OPERATIONAL_DESCRIPTOR');
 const endpoint=v.endpoints.find(e=>e.id===c.endpointId);
 requireThat(endpoint&&endpoint.availability==='live'&&https(endpoint.url)&&https(endpoint.observationRef),'NO_OBSERVED_ENDPOINT');
 const capabilities=v.capabilities.filter(x=>x.availability==='live'&&x.bindings.some(b=>b.endpointId===endpoint.id));
 requireThat(capabilities.length,'NO_OBSERVED_CAPABILITIES');
 const scheme=c.kind==='oauth2'?'oauth2':c.kind==='oidc_workload'?'oidc':c.kind==='bearer_api_key'?'equivalent':'none';
 for(const cap of capabilities)requireThat(cap.auth.mode==='public'||cap.auth.scheme===scheme,'AUTH_BINDING_MISMATCH');
 if(c.kind==='oauth2'){
  requireThat(https(c.metadataUrl)&&https(c.authorizationUrl)&&https(c.tokenUrl)&&https(c.observationRef)&&c.direction==='inbound','OAUTH_NOT_OBSERVED');
  requireThat(capabilities.filter(x=>x.auth.mode==='scoped').every(x=>x.auth.metadataUrl===c.metadataUrl),'OAUTH_METADATA_MISMATCH');
 }
 if(c.kind==='bearer_api_key')requireThat(https(c.issue)&&https(c.revoke)&&/^[A-Z_][A-Z0-9_]*$/.test(c.credentialEnv),'INVALID_BEARER_HANDOFF');
 if(c.kind==='oidc_workload')requireThat(https(c.issuer)&&https(c.metadataUrl)&&ident(c.audience)&&typeof c.authorizedRepository==='string'&&typeof c.authorizedRef==='string'&&typeof c.authorizedWorkflowRef==='string'&&/^[A-Z_][A-Z0-9_]*$/.test(c.credentialEnv),'INVALID_OIDC_HANDOFF');
 if(c.upstreamOAuth)requireThat(c.upstreamOAuth.direction==='upstream'&&https(c.upstreamOAuth.handoff),'INVALID_UPSTREAM_OAUTH');
 const ids=new Set(capabilities.map(x=>x.id));
 for(const x of n){
  requireThat(ident(x.id)&&!ids.has(x.id)&&effects.includes(x.effect)&&x.conformance==='native_only'&&x.idempotency==='not_uhail_verified'&&c.kind!=='public'&&Array.isArray(x.scopes)&&x.scopes.length&&x.scopes.every(ident)&&https(x.observationRef)&&typeof x.readback==='string'&&x.readback.length&&x.inputSchema?.type==='object'&&typeof x.notes==='string','INVALID_NATIVE_OPERATION');
  requireThat(endpoint.protocol==='mcp'?/^[a-z][a-z0-9_]+$/.test(x.operation):opPattern.test(x.operation),'INVALID_NATIVE_BINDING');
  ids.add(x.id);
 }
 const operations=[...capabilities.map(x=>({id:x.id,effect:x.effect,scopes:x.auth.scopes,operation:x.bindings.find(b=>b.endpointId===endpoint.id).operation,inputSchema:x.inputSchema,outputSchema:x.outputSchema,conformance:'uhail_discovery_validated',idempotency:x.idempotency,observationRef:x.observationRef,notes:x.auth.mode==='public'?'Public operation.':'Use only an authorized scoped grant.'})),...n];
 const files={'uhail-v2.json':json(v),'uhail-v1.json':json(legacy),'operational-manifest.json':json({standardRelease:{contract:'2.0.0',validator:'2.0.1',commit:'65b2d40952f5f6f72a4c741fc0e94be74890247b'},source:d.source,endpoint,connection:c,operations,notes:d.notes})};
 const rows=operations.map(x=>'- '+x.id+' ['+x.effect+'] '+x.operation+' — scopes: '+(x.scopes.join(', ')||'none')+'; '+x.conformance+'. '+x.notes+(x.readback?' Readback: '+x.readback:'')).join('\n');
 const label=legacy.product.name;
 const authorization=c.kind==='bearer_api_key'?'Create a scoped expiring key at '+c.issue+' and supply '+c.credentialEnv+' through your client credential store. Revoke at '+c.revoke+'.':c.kind==='oidc_workload'?'Run inside the existing authorized '+c.authorizedRepository+' '+c.authorizedRef+' workload ('+c.authorizedWorkflowRef+') with id-token: write, audience '+c.audience+'. Use the existing provider identity; a third-party desktop client cannot mint that grant. A separately authorized operator credential may be supplied only if issued by the existing service; no such grant is supplied here.':c.kind==='oauth2'?'Use the native browser consent flow from '+c.authorizationUrl+'; metadata '+c.metadataUrl+'. Use only approved scopes; do not paste authorization codes or tokens into chat.':'No credential required.';
 const upstream=c.upstreamOAuth?'\nUpstream OAuth (not inbound client authentication): '+c.upstreamOAuth.handoff+'. '+c.upstreamOAuth.notes+'\n':'';
 let setup='';
 if(endpoint.protocol==='mcp'){
  const e={type:'http',url:endpoint.url};
  const publicConfig={mcpServers:{[v.productId]:e}};
  files['cursor-mcp.json']=json(publicConfig);files['vscode-mcp.json']=json({servers:{[v.productId]:e}});
  const oe={type:'remote',url:endpoint.url,oauth:c.kind==='oauth2'?{}:false,codemode:false};
  files['opencode-public.json']=json({$schema:'https://opencode.ai/config.json',mcp:{servers:{[v.productId]:oe}}});
  if(c.kind==='bearer_api_key'){
   files['cursor-private.example.json']=json({mcpServers:{[v.productId]:{...e,headers:{Authorization:'Bearer YOUR_SCOPED_API_KEY'}}}});
   files['vscode-private.example.json']=json({servers:{[v.productId]:{...e,headers:{Authorization:'Bearer ${input:scoped-key}'}}},inputs:[{id:'scoped-key',type:'promptString',description:'Scoped '+label+' API key',password:true}]});
   files['opencode-private.json']=json({$schema:'https://opencode.ai/config.json',mcp:{servers:{[v.productId]:{...oe,headers:{Authorization:'Bearer {env:'+c.credentialEnv+'}'}}}}});
  }else if(c.kind==='oauth2'){
   files['opencode-oauth.json']=json({$schema:'https://opencode.ai/config.json',mcp:{servers:{[v.productId]:{...oe,oauth:{}}}}});
  }
  setup='Cursor: merge cursor-mcp.json or the private example into user configuration. VS Code: merge vscode-mcp.json or the secret-prompt private example. OpenCode v2: place opencode-public.json or opencode-private.json as opencode.json; supply the scoped environment credential before launching. For a deployed inbound OAuth server use opencode-oauth.json and opencode mcp auth '+v.productId+'. Claude Code: claude mcp add --transport http '+v.productId+' '+endpoint.url+'; use supported secure bearer or native OAuth if the server supports it. Browser clients that require inbound OAuth cannot connect to bearer-only private endpoints.\n';
 }else{
  requireThat(endpoint.protocol==='typed-http'||endpoint.protocol==='openapi','UNSUPPORTED_NATIVE_TRANSPORT');
  const paths={};
  for(const x of operations){
   const match=x.operation.match(opPattern);requireThat(match,'INVALID_HTTP_BINDING');
   const method=match[1].toLowerCase(),path=match[2],params=[...path.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m=>({name:m[1],in:'path',required:true,schema:x.inputSchema.properties?.[m[1]]||{type:'string'}}));
   (paths[path]??={})[method]={operationId:x.id,summary:x.id,description:x.notes,parameters:params,security:x.scopes.length?[{operatorBearer:[]}]:[],...(method==='get'?{}:{requestBody:{required:true,content:{'application/json':{schema:{type:'object',additionalProperties:false}}}}}),responses:{'200':{description:'Native response; inspect result before claiming effect',content:{'application/json':{schema:x.outputSchema||{type:'object'}}}},'401':{description:'Missing or invalid credential'},'403':{description:'Scope denied'},'409':{description:'Native operation conflict'}}};
  }
  files['openapi.json']=json({openapi:'3.1.0',info:{title:label+' operator',version:'1.0.0'},servers:[{url:endpoint.url}],paths,components:{securitySchemes:{operatorBearer:{type:'http',scheme:'bearer',bearerFormat:c.kind==='oidc_workload'?'JWT':'API key',description:c.authMetadata}}}});
  files['invoke-http.mjs']=`import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('./operational-manifest.json',import.meta.url)));
const c=manifest.connection,op=manifest.operations.find(o=>o.id===process.argv[2]);
if(!op)throw Error('UNKNOWN_OPERATION');
const input=JSON.parse(process.argv[3]||'{}');
if(!input||typeof input!=='object'||Array.isArray(input))throw Error('INVALID_INPUT');
for(const k of Object.keys(input))if(!Object.hasOwn(op.inputSchema.properties||{},k))throw Error('UNKNOWN_PARAMETER');
for(const k of op.inputSchema.required||[])if(!Object.hasOwn(input,k))throw Error('REQUIRED_PARAMETER');
const [method,template]=op.operation.split(' ');
const path=template.replace(/\\{([a-zA-Z0-9_]+)\\}/g,(_,k)=>{const value=input[k],rule=op.inputSchema.properties[k];if(typeof value!=='string'||(rule.pattern&&!new RegExp(rule.pattern).test(value)))throw Error('INVALID_PATH_PARAMETER');return encodeURIComponent(value)});
let token=process.env[c.credentialEnv];
if(!token&&c.kind==='oidc_workload'){
 if(process.env.GITHUB_REPOSITORY!==c.authorizedRepository||process.env.GITHUB_REF!==c.authorizedRef||process.env.GITHUB_WORKFLOW_REF!==c.authorizedWorkflowRef||!process.env.ACTIONS_ID_TOKEN_REQUEST_URL||!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw Error('AUTHORIZED_WORKLOAD_REQUIRED');
 const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);u.searchParams.set('audience',c.audience);
 const res=await fetch(u,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('OIDC_TOKEN_HTTP_'+res.status);token=(await res.json()).value;
}
if(op.scopes.length&&!token)throw Error('SCOPED_CREDENTIAL_REQUIRED');
const response=await fetch(manifest.endpoint.url+path,{method,headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},...(method==='GET'?{}:{body:'{}'}),signal:AbortSignal.timeout(30000),redirect:'error'});
if(!response.ok)throw Error('OPERATOR_HTTP_'+response.status+'; do not replay ambiguous writes; perform native readback');
console.log(JSON.stringify(await response.json()));
`;
  setup='Run node invoke-http.mjs get_directives {} from the authorized workload, or use the generated OpenAPI with its actual credential. For write/delegation, invoke the explicit operation with the canonical mission identifier and then perform the declared readback. No new MCP wrapper is supplied for the typed HTTP endpoint.\n';
 }
 files['CONNECT.md']='# Connect '+label+'\n\n'+authorization+'\n'+upstream+'\n'+setup+'\n'+rows+'\n\nNative-only operations retain their actual effect and scope. They do not claim UHAIL replay, financial settlement or completed jobs. If an effect is uncertain, read back state before another attempt.\n';
 files['SKILL.md']='---\nname: use-'+v.productId+'-operations\ndescription: Use authorized native '+label+' operations with explicit scopes and verified readback.\n---\n'+files['CONNECT.md']+'\nUse structuredContent when present; otherwise parse native MCP JSON text. Stop on isError or HTTP error; preserve source result and evidence. Never infer an effect from acceptance. Never expose secrets.\n';
 const links=Object.keys(files).filter(k=>k!=='SKILL.md');
 files['connect.css']='body{max-width:800px;margin:auto;padding:32px 20px;background:#10151b;color:#e9edf2;font:16px/1.6 system-ui}a{color:#9cd7ff}section{padding:20px;border:1px solid #34424e;border-radius:12px;margin:20px 0;overflow-wrap:anywhere}small{color:#a9b7c2}\n';
 files['connect.html']='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect '+esc(label)+'</title><link rel="stylesheet" href="connect.css"></head><body><h1>Connect your AI — '+esc(label)+'</h1><p><a href="../connect.html">Existing public reference</a></p><section><h2>Authorize</h2><p>'+esc(authorization)+'</p>'+(c.upstreamOAuth?'<p><a href="'+esc(c.upstreamOAuth.handoff)+'">Provider OAuth connection</a> (upstream only, not inbound client sign-in).</p>':'')+'</section><section><h2>Choose your installation package</h2><ul>'+links.map(k=>'<li><a href="'+k+'">'+k+'</a></li>').join('')+'</ul></section><section><h2>Available operations and effects</h2>'+operations.map(x=>'<p><strong>'+esc(x.id)+'</strong> — '+esc(x.effect)+' · '+esc(x.scopes.join(', ')||'public')+' <small>'+esc(x.conformance)+'</small><br>'+esc(x.notes)+(x.readback?'<br>Readback: '+esc(x.readback):'')+'</p>').join('')+'</section><p>Installation files are not evidence of a customer connection. Verify the operation and its readback in your client.</p></body></html>\n';
 return files;
}
