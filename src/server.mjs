import express from 'express';
import {organizationRouter,initOrganizations} from './organizations.mjs';
import {workflowRouter,initWorkflows,startWorkflowRecovery,recoverExpiredWorkflow} from './native-workflows.mjs';
import Stripe from 'stripe';
import {AGENT_OPERATIONS,allowedAgentOperation,runAgentOperation,agentWorkspaceUsage,reserveAgentWorkspaceRun} from './agent-product-workspace.mjs';
import {agentCatalog,deriveAgentEntitlements,allCustomerSubscriptions,updateFoundrySubscription,agentCheckout,agentPortal,reconcileCompletedCheckout} from './product-billing.mjs';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readFileSync,readdirSync} from 'node:fs';
import {q,initDb,requireAuth,ownedServer,pool} from './db.mjs';
import {classifyFoundryDatabaseStartup} from './foundry-recovery-evidence.mjs';
import {createBoundedStartupFailureServer} from './foundry-startup-health.mjs';
import {token,sha,passwordHash,passwordMatches,validatedTarget,specTools,toolUrl,safeGet,enforceOrigin,throttle,publicFileKind} from './security.mjs';
import {managedMcp,foundryMcp} from './mcp.mjs';
import {allows,keyGrant,bearerValue,operationGrant,explicitScope,workspaceContextProject} from './agent-access.mjs';
import {writeDefinition} from './managed-write.mjs';
import {commissionFounderOperator} from './commission-founder-operator.mjs';
import {inboundOAuthRouter,oauthResource,oauthChallenge,workspaceOAuthResource,workspaceOAuthChallenge,foundryOAuthRoute,implicitOpenAIResource} from './inbound-oauth.mjs';
import {activeTools,markDraftChanged,publishDraftServer} from './publication.mjs';
import {upstreamKeyRouter,upstreamEncryptionReady,allowedBearer,encryptUpstreamKey} from './upstream.mjs';
import {providerCatalog,resolveProviderStarter} from './provider-starters.mjs';
import {listOwnedSources} from './owned-read-source.mjs';
import {listExternalSources,externalSourceRouter} from './external-mcp.mjs';
import {inspectMcp,inspectionRemedies} from './mcp-inspection.mjs';
import {publicTemplates,findTemplate} from './templates.mjs';
import {recordActivation} from './activation.mjs';
import {expansionRouter,attachReferral,snapshotServer,applyPilotWebhook} from './expansion.mjs';
import {customerOrdersRouter} from './customer-orders.mjs';
import {oauthRouter,guardedManagedGet} from './oauth.mjs';
import {judgemeRouter,judgemeMcp} from './judgeme/integration.mjs';
import {googleAgentRouter,googleAgentMcp} from './google-agent.mjs';
import {providerGatewayRouter} from './provider-gateway.mjs';
import {opportunityRouter} from './opportunities.mjs';
import {prospectRouter,seedProspectAccounts} from './prospects.mjs';
import {resolveOpenapiInput,openapiPreview,openapiWriteCandidates} from './openapi.mjs';
import {planIntegration,previewFingerprint,engineerSelection} from './integration-engineer.mjs';
import {integrationPassport,integrationDoctor,validPublicSlug} from './launch-intelligence.mjs';
import {outcomeEvidenceRouter} from './outcome-evidence.mjs';
import {commercialOffers,recommendOffer,commercialDiscoveryText} from './agent-commerce.mjs';
import {verificationLabRouter} from './verification-lab.mjs';
import {openapiWatchRouter} from './openapi-watch.mjs';
import {agencyRouter} from './agency.mjs';
import {channelRouter} from './channel.mjs';
import {renderOperational} from './plugin-kit/operational-render.mjs';
import {compileIntegration} from './plugin-kit/integration-kit.mjs';
import {safeRepairRouter} from './repair-draft.mjs';
import {socialIdentityRouter,safeReturn} from './social-identity.mjs';
import {passkeyRouter,passkeyOrigin} from './passkeys.mjs';
import {emailIdentityRouter,emailConfig} from './email-identity.mjs';
import {initManagedInference} from './managed-inference.mjs';
import {nativeChatRouter,initNativeChat} from './native-chat.mjs';
import {workspaceAssetsRouter,initWorkspaceAssets} from './workspace-assets.mjs';
import {workspaceContextGrantOwned} from './workspace-context-read.mjs';
import {MCP_PROTOCOL_VERSION,SERVER_VERSION} from './version.mjs';
import {buildServerCard,mountServerCardRoutes,buildAICatalog,mountAICatalogRoute} from './server-card.mjs';

const app=express(),port=Number(process.env.PORT||3000);
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public');
const stripe=process.env.STRIPE_SECRET_KEY?new Stripe(process.env.STRIPE_SECRET_KEY,{apiVersion:'2026-10-28.endive'}):null;
app.disable('x-powered-by');app.set('trust proxy',1);
const edgeKey=process.env.FOUNDRY_EDGE_INTERNAL_KEY;
if(edgeKey){
 if(edgeKey.length<40)throw Error('Invalid edge runtime configuration');
 const canonical=new URL(process.env.PUBLIC_URL);
 app.use((req,res,next)=>{
  const supplied=Buffer.from(req.get('x-foundry-edge-key')||''),expected=Buffer.from(edgeKey);
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.status(404).end();
  req.headers.host=canonical.host;req.headers['x-forwarded-host']=canonical.host;req.headers['x-forwarded-proto']='https';
  delete req.headers['x-foundry-edge-key'];next();
 });
 // This endpoint is reachable only through the internal container binding.
 app.post('/__edge/recovery',async(req,res)=>{
  try{
   await recoverExpiredWorkflow();
   const pending=(await q("SELECT EXISTS (SELECT 1 FROM native_workflow_runs WHERE status='running') AS running,(SELECT min(next_at) FROM native_workflow_triggers WHERE enabled AND kind='schedule') AS next_at")).rows[0];
   res.set('Cache-Control','no-store').json(pending);
  }catch{res.status(503).json({error:'RECOVERY_UNAVAILABLE'});}
 });
}
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'");next();});
// Match actual static files and Express HTML aliases, not arbitrary URL suffixes.
const publicFiles=new Map();
function indexPublicFiles(dir,prefix=''){
 for(const entry of readdirSync(dir,{withFileTypes:true})){
  const file=prefix+'/'+entry.name;
  if(entry.isDirectory()){if(!entry.name.startsWith('.'))indexPublicFiles(path.join(dir,entry.name),file);continue;}
  if(!entry.isFile()||entry.name.startsWith('.'))continue;
  const kind=publicFileKind(file);
  if(kind==='page'){
   publicFiles.set(file,kind);publicFiles.set(file.slice(0,-5),kind);
   if(file==='/index.html')publicFiles.set('/',kind);
  }else if(kind==='asset')publicFiles.set(file,kind);
 }
}
indexPublicFiles(ROOT);
// The dynamic, cacheable discovery document is a public page, not an API operation.
publicFiles.set('/llms.txt','page');
// Public MCP discovery metadata is a cacheable document, not an API operation.
publicFiles.set('/.well-known/mcp/server-card.json','page');
publicFiles.set('/.well-known/ai-catalog.json','page');
publicFiles.set('/mcp/foundry/server-card','page');
app.use(throttle({publicFiles}));
const j=(res,code,error)=>res.status(code).json({error});
const string=(v,max=240)=>typeof v==='string'?v.trim().slice(0,max):'';
const validSlug=s=>/^[a-z][a-z0-9-]{2,48}$/.test(s)&&!['foundry','authorized','judgeme','google-workspace'].includes(s);
const cookie=(res,value)=>res.cookie('mcpf_session',value,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:14*86400*1000});
const auth=(...args)=>requireAuth(...args);
const readKey=async(header,resource=null)=>{const raw=bearerValue(header);if(!raw)return null;const {rows}=await q('SELECT a.id,a.email,a.plan,k.id AS key_id,k.scopes,k.expires_at,k.oauth_resource,k.oauth_client_id FROM api_keys k JOIN accounts a ON a.id=k.owner_id WHERE k.token_hash=$1 AND k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at>now()) AND (k.oauth_resource IS NULL OR k.oauth_resource=$2)',[sha(raw),resource]);return rows[0]||null;};
const serverResourceAuth=operation=>async(req,res,next)=>{if(req.get('authorization')===undefined)return auth(req,res,next);const p=await readKey(req.get('authorization'));if(!p)return j(res,401,'MCP_INVALID_CREDENTIALS');if(!explicitScope(p,'studio:server:'+operation+':'+req.params.id))return j(res,403,'MCP_INSUFFICIENT_SCOPE');req.user=p;next();};
const denied=(res,error='MCP_INVALID_CREDENTIALS')=>{res.set('WWW-Authenticate','Bearer error="invalid_token"');return j(res,401,error);};

// Public proof of control for OpenAI plugin domain verification; no credentials.
app.get('/.well-known/openai-apps-challenge',(req,res)=>{
 const token=process.env.OPENAI_APPS_CHALLENGE||'';
 if(req.hostname!=='mcp.noetfield.com'||!/^[A-Za-z0-9_-]{20,256}$/.test(token))return res.sendStatus(404);
 return res.set('Cache-Control','no-store').type('text/plain').send(token);
});
app.get('/healthz',async(_req,res)=>{try{await q('SELECT 1');res.json({ok:true,product:'MCP Foundry',version:SERVER_VERSION,store:'cloudflare-do-sqlite',protocol:MCP_PROTOCOL_VERSION});}catch{res.status(503).json({ok:false,error:'DATABASE_UNAVAILABLE'});}});
app.get('/api/status',(_req,res)=>res.json({product:'MCP Foundry',version:SERVER_VERSION,protocol:MCP_PROTOCOL_VERSION,features:{builder:true,openapi:true,directory:true,managed_mcp:true,billing_configured:!!(stripe&&process.env.STRIPE_PRICE_ID&&process.env.STRIPE_WEBHOOK_SECRET),custom_checkout_available:!!(stripe&&process.env.STRIPE_WEBHOOK_SECRET),agent_subscription_checkout_configured:!!(stripe&&agentCatalog()&&process.env.STRIPE_WEBHOOK_SECRET&&process.env.PUBLIC_URL),published_revisions:true,private_upstream_key_configured:upstreamEncryptionReady()},deployment:{git_sha:process.env.RAILWAY_GIT_COMMIT_SHA||process.env.GIT_COMMIT_SHA||null}}));

// Mount MCP endpoints BEFORE JSON body parsing. The official SDK owns HTTP content parsing.
app.all('/mcp/google-workspace',async(req,res,next)=>{try{const p=await readKey(req.get('authorization'),workspaceOAuthResource());if(!p){res.set('WWW-Authenticate',workspaceOAuthChallenge());return j(res,401,'MCP_AUTHORIZATION_REQUIRED')}if(!explicitScope(p,'google-workspace:read')){res.set('WWW-Authenticate',workspaceOAuthChallenge()+', error="insufficient_scope"');return j(res,403,'MCP_INSUFFICIENT_SCOPE')}return googleAgentMcp(p)(req,res,next)}catch(e){next(e)}});
app.all('/mcp/judgeme',async(req,res,next)=>{
  try{
    const header=req.get('authorization');
    const principal=await readKey(header);
    if(!principal)return denied(res,header===undefined?'MCP_API_KEY_REQUIRED':'MCP_INVALID_CREDENTIALS');
    if(!allows(principal,'judgeme:invoke'))return j(res,403,'MCP_INSUFFICIENT_SCOPE');
    return judgemeMcp(principal)(req,res,next);
  }catch(error){next(error);}
});
app.all('/mcp/foundry',async(req,res,next)=>{
  try{
    const header=req.get('authorization');
    const principal=await readKey(header);
    if(header!==undefined&&!principal)return denied(res);
    return foundryMcp(principal)(req,res,next);
  }catch(error){next(error);}
});
app.all('/mcp/authorized',async(req,res,next)=>{
 try{
   const branded=req.hostname==='mcp.noetfield.com';
   const resource=oauthResource(branded);
   const principal=await readKey(req.get('authorization'),resource);
   if(!principal){res.set('WWW-Authenticate',oauthChallenge(branded));return j(res,401,'MCP_AUTHORIZATION_REQUIRED');}
   return foundryMcp(principal,{directoryPlugin:branded})(req,res,next);
 }catch(e){next(e);}
});
app.all('/mcp/:slug',async(req,res,next)=>{
  try{
    const {rows}=await q("SELECT s.*,a.plan AS owner_plan,lower(a.email) AS owner_email FROM servers s JOIN accounts a ON a.id=s.owner_id WHERE s.slug=$1 AND s.status='published'",[req.params.slug]);
    const server=rows[0];if(!server)return j(res,404,'SERVER_NOT_FOUND');
    const header=req.get('authorization');
    const principal=await readKey(header);
    if(header!==undefined&&!principal)return denied(res);
    if(server.visibility==='public'&&server.owner_email.endsWith('@foundry.invalid'))return j(res,404,'SERVER_NOT_FOUND');
    if(server.visibility!=='public'&&principal?.id!==server.owner_id)return denied(res,'MCP_API_KEY_REQUIRED');
    if(principal&&!allows(principal,'managed:invoke'))return j(res,403,'MCP_INSUFFICIENT_SCOPE');
    const tools=activeTools(server);
    if(!tools)return j(res,503,'PUBLISHED_REVISION_UNAVAILABLE');
    return managedMcp(server,tools,principal)(req,res,next);
  }catch(e){next(e);}
});

app.post('/api/stripe/webhook',express.raw({type:'application/json'}),async(req,res)=>{
  if(!process.env.STRIPE_WEBHOOK_SECRET)return j(res,503,'BILLING_NOT_CONFIGURED');
  let event;try{event=Stripe.webhooks.constructEvent(req.body,req.get('stripe-signature')||'',process.env.STRIPE_WEBHOOK_SECRET);}catch{return j(res,400,'INVALID_WEBHOOK_SIGNATURE');}
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const done=await client.query('INSERT INTO billing_events(event_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING event_id',[event.id]);
    if(done.rowCount===0){await client.query('COMMIT');return res.json({received:true,duplicate:true});}
    if(event.type==='checkout.session.completed'||event.type==='checkout.session.async_payment_succeeded'){
      await reconcileCompletedCheckout(client,stripe,event.data.object,process.env.STRIPE_PRICE_ID,agentCatalog());
    }
    if(['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type)){
      await updateFoundrySubscription(client,stripe,event,process.env.STRIPE_PRICE_ID);
    }
    await applyPilotWebhook(client,event);
    await client.query('COMMIT');return res.json({received:true});
  }catch(e){await client.query('ROLLBACK');return j(res,500,'WEBHOOK_WRITE_FAILED');}finally{client.release();}
});

app.use(express.json({limit:'300kb'}));
const legacyFoundryOAuth=inboundOAuthRouter();
const brandedFoundryOAuth=inboundOAuthRouter({branded:true});
const legacyBrandedOAuth=inboundOAuthRouter({branded:true,legacyIssuer:true});
// Parse only Foundry OAuth form requests before choosing an exact resource-bound router.
app.post(['/oauth/authorize','/oauth/token','/oauth/revoke'],express.urlencoded({extended:false,limit:'12kb'}));
app.use(async(req,res,next)=>{
 try{
  const params=req.method==='GET'?req.query:req.body;
  req.foundryImplicitResource=await implicitOpenAIResource({host:req.hostname,path:req.path,method:req.method,params});
  const route=foundryOAuthRoute(req.hostname,req.path,req.method,params?.resource??req.foundryImplicitResource);
  return (route==='branded'?brandedFoundryOAuth:route==='legacy-branded'?legacyBrandedOAuth:legacyFoundryOAuth)(req,res,next);
 }catch(e){next(e);}
});
app.use(inboundOAuthRouter({workspace:true}));
app.use('/api',enforceOrigin);
app.use('/api/chat',nativeChatRouter());
app.use('/api/workspace-assets',workspaceAssetsRouter());
app.use('/api/auth',express.urlencoded({extended:false,limit:'8kb'}));
app.use(socialIdentityRouter({passkey:req=>!!passkeyOrigin(req.hostname),email:()=>!!emailConfig()}));
app.use(passkeyRouter());
app.use(emailIdentityRouter());
const nativeForm=req=>!!req.is('application/x-www-form-urlencoded');
function authResult(req,res,status,body){if(!nativeForm(req))return res.status(status).json(body);const u=new URL(safeReturn(req.body?.return_to),'https://foundry.invalid');if(status>=400){u.searchParams.set('auth_error',body.error);u.searchParams.set('auth_mode',req.path.endsWith('/register')?'register':'login')}return res.redirect(303,u.pathname+u.search+u.hash)}
app.post('/api/auth/register',async(req,res)=>{
  const email=string(req.body?.email,180).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return authResult(req,res,400,{error:'VALID_EMAIL_REQUIRED'});
  let hash;try{hash=passwordHash(req.body?.password);}catch(e){return authResult(req,res,400,{error:'INVALID_PASSWORD'});}
  const uid=randomUUID(),sid=token();
  try{await q('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3)',[uid,email,hash]);
    await q("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '14 days')",[sha(sid),uid]);
    await recordActivation('account_created',uid);
    try{if(req.body?.referral_code)await attachReferral(uid,req.body.referral_code);}catch(e){console.error('signup_referral_write_failed',e?.code||'UNKNOWN');}
    cookie(res,sid);authResult(req,res,201,{account:{id:uid,email,plan:'free'}});
  }catch(e){return authResult(req,res,e.code==='23505'?409:500,{error:e.code==='23505'?'EMAIL_ALREADY_EXISTS':'REGISTER_FAILED'});}
});
app.post('/api/auth/login',async(req,res)=>{
 const email=string(req.body?.email,180).toLowerCase(),password=req.body?.password;
 if(typeof password!=='string')return authResult(req,res,400,{error:'INVALID_LOGIN'});
 const {rows}=await q('SELECT * FROM accounts WHERE email=$1',[email]);
 if(!rows.length||!passwordMatches(password,rows[0].password_hash))return authResult(req,res,401,{error:'INVALID_LOGIN'});
 // Serialize password login with Google recovery; an old password must
 // never create a new session after the account's credential is replaced.
 const sid=token();const session=await q("INSERT INTO sessions(token_hash,account_id,expires_at) SELECT $1,id,now()+interval '14 days' FROM accounts WHERE id=$2 AND password_hash=$3 FOR UPDATE",[sha(sid),rows[0].id,rows[0].password_hash]);
 if(!session.rowCount)return authResult(req,res,401,{error:'INVALID_LOGIN'});
 cookie(res,sid);authResult(req,res,200,{account:{id:rows[0].id,email,plan:rows[0].plan}});
});
app.post('/api/auth/logout',async(req,res)=>{
 const sid=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('mcpf_session='))?.slice('mcpf_session='.length);
 if(sid)await q('DELETE FROM sessions WHERE token_hash=$1',[sha(sid)]);
 res.clearCookie('mcpf_session',{path:'/'});res.json({ok:true});
});
app.get('/api/me',auth,(req,res)=>res.json({account:req.user}));
app.get('/api/me/activation',auth,async(req,res)=>{
 const [events,live]=await Promise.all([
   q("SELECT name,max(created_at) AS latest FROM activation_events WHERE account_id=$1 GROUP BY name",[req.user.id]),
   q("SELECT count(*)::int AS successful_calls FROM tool_events te JOIN servers s ON s.id=te.server_id WHERE s.owner_id=$1 AND te.success=true",[req.user.id])
 ]);
 const completed=Object.fromEntries(events.rows.map(row=>[row.name,row.latest]));
 res.json({completed,successful_managed_calls:live.rows[0].successful_calls,source:'observed_account_operations',payments_collected:null});
});
app.delete('/api/account',auth,async(req,res)=>{
  // Account owner must re-enter the password. This also makes temporary live
  // conformance accounts safely removable without leaving test traffic behind.
  if(typeof req.body?.password!=='string')return j(res,400,'PASSWORD_REQUIRED');
  const {rows}=await q('SELECT password_hash FROM accounts WHERE id=$1',[req.user.id]);
  if(!rows.length||!passwordMatches(req.body.password,rows[0].password_hash))return j(res,403,'INVALID_PASSWORD');
  await q('DELETE FROM accounts WHERE id=$1',[req.user.id]);
  res.clearCookie('mcpf_session',{path:'/'});
  res.json({deleted:true});
});
app.get('/api/templates',(_req,res)=>res.json({templates:publicTemplates(),kind:'live-public-api-onboarding',note:'Templates are API examples, not customer or marketplace listings'}));
app.get('/api/provider-templates',(_req,res)=>res.json({providers:providerCatalog(),credential_encryption_ready:upstreamEncryptionReady(),note:'Foundry read-only starters, not connected accounts or partner endorsements'}));

app.post('/api/pilot-interest',async(req,res)=>{
  const email=string(req.body?.email,180).toLowerCase();
  const contact_name=string(req.body?.contact_name,120);
  const company=string(req.body?.company,160);
  const website=string(req.body?.website,300);
  const project_brief=string(req.body?.project_brief,2000);
  const service_package=string(req.body?.service_package,30).toLowerCase()||'custom';
  if(!['quickstart','launch','private','care','agency','custom'].includes(service_package))return j(res,400,'INVALID_SERVICE_PACKAGE');
  // Honeypot is ignored without creating any stored prospect record.
  if(req.body?.nickname)return res.status(202).json({received:true});
  if(req.body?.contact_consent!==true)return j(res,400,'CONTACT_CONSENT_REQUIRED');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!contact_name||project_brief.length<20)return j(res,400,'NAME_EMAIL_AND_PROJECT_BRIEF_REQUIRED');
  if(website){try{const parsed=new URL(website);if(parsed.protocol!=='https:')return j(res,400,'HTTPS_WEBSITE_REQUIRED');}catch{return j(res,400,'VALID_WEBSITE_REQUIRED');}}
  try{
    const {rows}=await q(`INSERT INTO pilot_leads(id,email,contact_name,company,website,project_brief,contact_consent,contact_consent_at,marketing_consent,service_package)
      VALUES($1,$2,$3,$4,$5,$6,true,now(),$7,$8)
      ON CONFLICT(email) DO UPDATE SET contact_name=excluded.contact_name,company=excluded.company,
      website=excluded.website,project_brief=excluded.project_brief,contact_consent=true,
      contact_consent_at=COALESCE(pilot_leads.contact_consent_at,excluded.contact_consent_at),
      marketing_consent=excluded.marketing_consent,service_package=excluded.service_package,updated_at=now()
      RETURNING id,created_at`,
      [randomUUID(),email,contact_name,company,website,project_brief,req.body?.marketing_consent===true,service_package]);
    return res.status(202).json({received:true,reference:rows[0].id,kind:'pilot_enquiry',service_package,payment_collected:false});
  }catch(error){console.error('pilot_lead_write_failed',error?.code||'UNKNOWN');return j(res,503,'ENQUIRY_SAVE_UNAVAILABLE');}
});
// Admin access is an independent operator secret: public account emails
// are not verified identities and must never authorize lead data access.
const operator=(req,res,next)=>{
 const expected=process.env.FOUNDRY_ADMIN_TOKEN||'';
 if(expected.length<40)return j(res,503,'OPERATOR_TOKEN_NOT_CONFIGURED');
 const token=req.get('authorization')?.replace(/^Bearer /i,'')||'';
 const a=Buffer.from(sha(token),'hex'),b=Buffer.from(sha(expected),'hex');
 if(!token||token.length>512||!timingSafeEqual(a,b))return j(res,403,'OPERATOR_AUTH_REQUIRED');
 next();
};
app.get('/api/admin/pilot-interest',operator,async(req,res)=>{
  const {rows}=await q('SELECT id,contact_name,email,company,website,project_brief,service_package,contact_consent,contact_consent_at,marketing_consent,status,created_at,updated_at FROM pilot_leads ORDER BY updated_at DESC LIMIT 100');
  res.json({leads:rows});
});
app.patch('/api/admin/pilot-interest/:id',operator,async(req,res)=>{
  const allowed=new Set(['new','contacted','qualified','closed']);
  if(!allowed.has(req.body?.status))return j(res,400,'INVALID_LEAD_STATUS');
  const {rows}=await q('UPDATE pilot_leads SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,status,updated_at',[req.body.status,req.params.id]);
  if(!rows.length)return j(res,404,'LEAD_NOT_FOUND');
  res.json({lead:rows[0]});
});
app.get('/api/admin/overview',operator,async(req,res)=>{
  const [leads,accounts,servers,events]=await Promise.all([
    q('SELECT status,count(*)::int AS count FROM pilot_leads GROUP BY status ORDER BY status'),
    q('SELECT count(*)::int AS n FROM accounts'),
    q("SELECT count(*)::int total,count(*) FILTER (WHERE status='published')::int published FROM servers"),
    q("SELECT count(*)::int AS calls,count(*) FILTER(WHERE success)::int AS successes FROM tool_events WHERE created_at>now()-interval '7 days'")
  ]);
  res.json({pilot_leads:leads.rows,accounts:accounts.rows[0].n,servers:servers.rows[0],observed_7d_calls:events.rows[0]});
});
// Distinct verified workspace stages; no pageviews, inferred humans or payment claims.
app.get('/api/admin/funnel',operator,async(req,res)=>{
 const [registrations,stageRows,tools,paidLeads]=await Promise.all([
   q("SELECT count(*)::int n FROM accounts WHERE created_at>now()-interval '30 days' AND email NOT LIKE '%@foundry.invalid'"),
   q("SELECT ae.name,count(DISTINCT ae.account_id)::int AS accounts FROM activation_events ae JOIN accounts a ON a.id=ae.account_id WHERE ae.created_at>now()-interval '30 days' AND a.email NOT LIKE '%@foundry.invalid' GROUP BY ae.name"),
   q("SELECT count(DISTINCT s.owner_id)::int AS workspaces,count(*)::int AS successful_calls FROM tool_events te JOIN servers s ON s.id=te.server_id JOIN accounts a ON a.id=s.owner_id WHERE te.success=true AND te.created_at>now()-interval '30 days' AND a.email NOT LIKE '%@foundry.invalid'"),
   q("SELECT count(*)::int AS n FROM pilot_leads WHERE created_at>now()-interval '30 days'")
 ]);
 const stages=Object.fromEntries(stageRows.rows.map(r=>[r.name,r.accounts]));
 return res.json({
   window:'rolling_30_days',
   accounts_created:registrations.rows[0].n,
   template_started:stages.template_started||0,
   created_server:stages.server_created||0,
   added_tool:stages.tool_added||0,
   first_live_test:stages.tool_test_succeeded||0,
   published:stages.server_published||0,
   minted_api_key:stages.api_key_created||0,
   executed_managed_tool:tools.rows[0].workspaces,
   successful_managed_calls:tools.rows[0].successful_calls,
   scoped_pilot_enquiries:paidLeads.rows[0].n,
   payments_collected:null,
   caveat:'Verified observed events only; test accounts are excluded. No website visits, externally distinct people or paid revenue inferred.'
 });
});
app.use(expansionRouter({auth,operator,stripe}));
app.use(customerOrdersRouter());
app.use(opportunityRouter({operator}));
app.use(prospectRouter({operator}));
app.use(oauthRouter({auth}));
app.use(judgemeRouter({auth}));
app.use(googleAgentRouter({auth,operator}));
app.use(providerGatewayRouter({auth}));
app.use(externalSourceRouter({auth}));
app.post('/api/doctor/external',auth,async(req,res)=>{try{res.set('Cache-Control','no-store');const report=await inspectMcp(req.body?.endpoint);res.json({...report,recommendations:inspectionRemedies(report)})}catch{return j(res,400,'INVALID_EXTERNAL_ENDPOINT')}});
app.use(outcomeEvidenceRouter({operator,stripe}));
app.get('/llms.txt',(_req,res)=>res.type('text/plain').set('Cache-Control','public, max-age=300').send(commercialDiscoveryText()));
app.get('/llms-full.txt',(_req,res)=>res.type('text/plain').set('Cache-Control','public, max-age=300').send(commercialDiscoveryText()+'\n## Technical integration\n- Remote MCP: https://mcp.noetfield.com/mcp/foundry (initialize and tools/list with a compatible client; do not infer tool success from an HTTP GET).\n- Registry metadata: https://mcp.noetfield.com/server.json\n- Connection instructions: https://mcp.noetfield.com/developers\n- Published integrations: https://mcp.noetfield.com/marketplace\n- Current configuration: https://mcp.noetfield.com/api/status\n- Inspect endpoints: https://mcp.noetfield.com/doctor\n- Integration passport: https://mcp.noetfield.com/passport\n- Managed execution and private workspaces require the applicable authorization.\n- Use the current commercial catalog and existing purchase paths; do not infer payment or delivery from an offer.\n'));
app.get('/api/agent-commerce',(_req,res)=>{res.setHeader('Cache-Control','no-store');res.json(commercialOffers());});
app.post('/api/agent-commerce/recommend',(req,res)=>{res.setHeader('Cache-Control','no-store');try{return res.json(recommendOffer(req.body));}catch{return res.status(400).json({error:'INVALID_SCOPE'});}});
app.use(verificationLabRouter({auth}));
app.use(openapiWatchRouter(auth));
app.use(agencyRouter(auth));
app.use(channelRouter(auth));
app.use(safeRepairRouter(auth));
app.use(upstreamKeyRouter({auth}));
app.get('/api/catalog',async(req,res)=>{
 const term=string(req.query.q,100);
 if(req.query.view==='discover'){
  const {rows}=await q(`WITH visible AS (
   SELECT s.slug,s.name,s.description,s.updated_at,jsonb_array_length(s.published_snapshot->'tools')::int AS tool_count
   FROM servers s JOIN accounts a ON a.id=s.owner_id
   WHERE s.status='published' AND s.visibility='public' AND s.published_snapshot IS NOT NULL
   AND lower(a.email) NOT LIKE '%@foundry.invalid'
   AND (s.name ILIKE $1 OR s.description ILIKE $1 OR s.slug ILIKE $1)
  ), ranked AS (SELECT *,row_number() OVER (PARTITION BY lower(trim(name)),coalesce(description,''),tool_count ORDER BY updated_at DESC,slug) AS rn,
   count(*) OVER (PARTITION BY lower(trim(name)),coalesce(description,''),tool_count)::int AS variant_count FROM visible),
   groups AS (SELECT lower(trim(name)) AS group_name,coalesce(description,'') AS group_description,tool_count,
   max(updated_at) AS updated_at,max(variant_count) AS variant_count,
   jsonb_agg(jsonb_build_object('slug',slug,'name',name,'description',description,'tool_count',tool_count,'updated_at',updated_at) ORDER BY rn) FILTER(WHERE rn<=12) AS variants
   FROM ranked GROUP BY lower(trim(name)),coalesce(description,''),tool_count)
   SELECT * FROM groups ORDER BY updated_at DESC,group_name LIMIT 24`,['%'+term+'%']);
  return res.json({servers:rows.map(g=>({...g.variants[0],variant_count:g.variant_count,variants:g.variants})),view:'discover',grouping:'name_description_tool_count',fixture_filter:'reserved_test_domain'});
 }
 const {rows}=await q("SELECT s.slug,s.name,s.description,s.updated_at,jsonb_array_length(s.published_snapshot->'tools')::int AS tool_count FROM servers s JOIN accounts a ON a.id=s.owner_id WHERE s.status='published' AND s.visibility='public' AND s.published_snapshot IS NOT NULL AND lower(a.email) NOT LIKE '%@foundry.invalid' AND (s.name ILIKE $1 OR s.description ILIKE $1) ORDER BY s.updated_at DESC LIMIT 50",['%'+term+'%']);
 res.json({servers:rows});
});
// Public evidence endpoints deliberately exclude private servers and upstream credentials.
async function publicLaunchEvidence(slug){
 if(!validPublicSlug(slug))return null;
 const {rows}=await q("SELECT s.id,s.slug,s.name,s.description,s.status,s.visibility,s.published_revision,s.published_snapshot,s.updated_at FROM servers s JOIN accounts a ON a.id=s.owner_id WHERE s.slug=$1 AND s.status='published' AND s.visibility='public' AND s.published_snapshot IS NOT NULL AND lower(a.email) NOT LIKE '%@foundry.invalid' LIMIT 1",[slug]);
 const server=rows[0];if(!server)return null;
 const [metrics,errors]=await Promise.all([
   q("SELECT count(*)::int AS calls,count(*) FILTER (WHERE success)::int AS successes,coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)),0)::int AS p95_ms,max(created_at) FILTER (WHERE success) AS last_success_at FROM tool_events WHERE server_id=$1 AND created_at>now()-interval '30 days'",[server.id]),
   q("SELECT coalesce(error_code,'TOOL_EXECUTION_ERROR') AS error_code,count(*)::int AS calls FROM tool_events WHERE server_id=$1 AND success=false AND created_at>now()-interval '30 days' GROUP BY error_code ORDER BY calls DESC LIMIT 8",[server.id])
 ]);
 return {server,metrics:metrics.rows[0],errors:errors.rows};
}
app.get('/api/passport/:slug',async(req,res)=>{
 const value=await publicLaunchEvidence(req.params.slug);
 if(!value)return j(res,404,'PUBLIC_SERVER_NOT_FOUND');
 res.setHeader('Cache-Control','public,max-age=30');
 const root=(process.env.PUBLIC_URL||'https://mcp-foundry-web-production.up.railway.app').replace(/\/$/,'');
 res.json(integrationPassport(value.server,value.metrics,root));
});
app.get('/api/doctor/:slug',async(req,res)=>{
 const value=await publicLaunchEvidence(req.params.slug);
 if(!value)return j(res,404,'PUBLIC_SERVER_NOT_FOUND');
 res.setHeader('Cache-Control','public,max-age=20');
 res.json(integrationDoctor(value.server,value.metrics,value.errors));
});

app.get('/api/servers/read-sources',auth,async(req,res)=>{res.set('Cache-Control','no-store');res.json({sources:[...await listOwnedSources(req.user.id),...await listExternalSources(req.user.id)]});});
app.get('/api/servers',auth,async(req,res)=>{
 const {rows}=await q('SELECT s.*,count(t.id)::int AS tool_count FROM servers s LEFT JOIN tools t ON t.server_id=s.id WHERE s.owner_id=$1 GROUP BY s.id ORDER BY s.created_at DESC',[req.user.id]);res.json({servers:rows});
});
app.post('/api/servers',auth,async(req,res)=>{
 const name=string(req.body?.name,100),slug=string(req.body?.slug,49).toLowerCase(),description=string(req.body?.description,400);
 if(!name||!validSlug(slug))return j(res,400,'VALID_NAME_AND_SLUG_REQUIRED');
 const count=await q('SELECT count(*)::int AS n FROM servers WHERE owner_id=$1',[req.user.id]);
 if(req.user.plan!=='pro'&&count.rows[0].n>=2)return j(res,403,'FREE_SERVER_LIMIT_REACHED');
 try{const {rows}=await q("INSERT INTO servers(id,owner_id,slug,name,description) VALUES($1,$2,$3,$4,$5) RETURNING *",[randomUUID(),req.user.id,slug,name,description]);await recordActivation('server_created',req.user.id,rows[0].id);res.status(201).json({server:rows[0]});}
 catch(e){return j(res,e.code==='23505'?409:500,e.code==='23505'?'SLUG_TAKEN':'SERVER_CREATE_FAILED');}
});
app.post('/api/servers/from-template',auth,async(req,res)=>{
  const template=findTemplate(string(req.body?.template_id,80));
  if(!template)return j(res,404,'STARTER_TEMPLATE_NOT_FOUND');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[req.user.id]);
    const count=await client.query('SELECT count(*)::int n FROM servers WHERE owner_id=$1',[req.user.id]);
    if(req.user.plan!=='pro'&&count.rows[0].n>=2){
      await client.query('ROLLBACK');return j(res,403,'FREE_SERVER_LIMIT_REACHED');
    }
    const id=randomUUID(),slug=template.id.replace(/_/g,'-')+'-'+randomUUID().slice(0,8);
    const created=await client.query("INSERT INTO servers(id,owner_id,slug,name,description) VALUES($1,$2,$3,$4,$5) RETURNING *",
      [id,req.user.id,slug,template.name,template.description]);
    for(const tool of template.tools){
      validatedTarget(tool.url);
      await client.query('INSERT INTO tools(id,server_id,name,description,url,params) VALUES($1,$2,$3,$4,$5,$6)',
        [randomUUID(),id,tool.name,tool.description,tool.url,JSON.stringify(tool.params)]);
    }
    await client.query('COMMIT');
    await recordActivation('template_started',req.user.id,id);
    res.status(201).json({server:created.rows[0],template_id:template.id,sample_args:template.sampleArgs,tools_added:template.tools.length,source:template.source});
  }catch(error){await client.query('ROLLBACK');console.error('template_create_failed',error?.code||'UNKNOWN');j(res,500,'TEMPLATE_CREATE_FAILED');}
  finally{client.release();}
});
// Reuse the existing server, tools, tenant, credential binding and publish lifecycle.
// A customer key is accepted only in the authenticated HTTPS browser request;
// it is encrypted and committed atomically with the private server, never echoed.
app.post('/api/servers/from-provider-template',auth,async(req,res)=>{
 res.set('Cache-Control','no-store');
 let template;
 try{template=resolveProviderStarter(req.body?.provider_id,req.body?.origin,req.body?.resources);}
 catch(e){return j(res,400,'INVALID_PROVIDER_STARTER_OR_ORIGIN');}
 const authenticated=template.auth!=='none',secret=req.body?.api_key;
 if(authenticated&&!upstreamEncryptionReady())return j(res,503,'UPSTREAM_ENCRYPTION_NOT_CONFIGURED');
 if(authenticated&&!allowedBearer(secret))return j(res,400,'PROVIDER_CREDENTIAL_REQUIRED');
 if(!authenticated&&secret!==undefined)return j(res,400,'PUBLIC_STARTER_DOES_NOT_ACCEPT_CREDENTIALS');
 const id=randomUUID(),slug=template.id.replace(/_/g,'-')+'-'+randomUUID().slice(0,8);
 let ciphertext;
 if(authenticated){try{ciphertext=encryptUpstreamKey(secret,id,template.hostname)}catch{return j(res,400,'INVALID_PROVIDER_CREDENTIAL')}}
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[req.user.id]);
  const count=await client.query('SELECT count(*)::int n FROM servers WHERE owner_id=$1',[req.user.id]);
  if(req.user.plan!=='pro'&&count.rows[0].n>=2){await client.query('ROLLBACK');return j(res,403,'FREE_SERVER_LIMIT_REACHED')}
  const created=await client.query("INSERT INTO servers(id,owner_id,slug,name,description,visibility) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
   [id,req.user.id,slug,template.name+' Integration','Foundry starter for '+template.name+'; actual upstream access must be tested.',authenticated?'private':'public']);
  for(const tool of template.tools){if(tool.method!=='GET')writeDefinition(tool);await client.query('INSERT INTO tools(id,server_id,name,description,url,params,method,write_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),id,tool.name,tool.description,tool.url,JSON.stringify(tool.params),tool.method,tool.write_policy?JSON.stringify(tool.write_policy):null]);}
  if(authenticated)await client.query('INSERT INTO server_upstream_keys(server_id,hostname,token_cipher,auth_scheme) VALUES($1,$2,$3,$4)',[id,template.hostname,ciphertext,template.auth]);
  await client.query('COMMIT');
  await recordActivation('template_started',req.user.id,id);
  res.status(201).json({server:created.rows[0],provider_id:template.id,tools_added:template.tools.length,credential_bound:authenticated,upstream_verified:false});
 }catch(e){await client.query('ROLLBACK').catch(()=>{});return j(res,500,'PROVIDER_STARTER_CREATE_FAILED')}
 finally{client.release()}
});
app.route('/api/servers/:id').patch(serverResourceAuth('edit'),updateServerProfile).put(serverResourceAuth('edit'),updateServerProfile);
async function updateServerProfile(req,res){
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const name=string(req.body?.name,100),description=string(req.body?.description,400);
 if(!name)return j(res,400,'SERVER_NAME_REQUIRED');
 const {rows}=await q('UPDATE servers SET name=$1,description=$2,updated_at=now() WHERE id=$3 AND owner_id=$4 RETURNING *',
 [name,description,server.id,req.user.id]);
 res.json({server:rows[0]});
}
app.delete('/api/servers/:id',auth,async(req,res)=>{
 const {rows}=await q('DELETE FROM servers WHERE id=$1 AND owner_id=$2 RETURNING id,slug',[req.params.id,req.user.id]);
 if(!rows.length)return j(res,404,'SERVER_NOT_FOUND');
 res.json({deleted:true,server:rows[0],endpoint_revoked:true});
});
app.get('/api/servers/:id',serverResourceAuth('read'),async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const tools=(await q('SELECT * FROM tools WHERE server_id=$1 ORDER BY name',[server.id])).rows;res.json({server,tools});
});
function validateTool(input){
 const name=string(input?.name,60).toLowerCase(),description=string(input?.description,280),url=string(input?.url,1500);
 if(!/^[a-z][a-z0-9_]{1,59}$/.test(name)||!description)return 'INVALID_TOOL_NAME_OR_DESCRIPTION';
 try{validatedTarget(url);}catch(e){return e.message;}
 if(input.method&&input.method!=='GET'){try{writeDefinition(input);return null;}catch(e){return e.message;}}
 if(!Array.isArray(input.params)||input.params.length>18)return 'INVALID_PARAMS';
 for(const p of input.params)if(!/^[a-zA-Z_][\w-]{0,63}$/.test(p.name)||!['path','query'].includes(p.in)||!['string','integer','number','boolean'].includes(p.type))return 'INVALID_PARAM_SCHEMA';
 return null;
}
app.post('/api/servers/:id/tools',auth,async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const err=validateTool(req.body);if(err)return j(res,400,err);
 const count=await q('SELECT count(*)::int AS n FROM tools WHERE server_id=$1',[server.id]);
 if(req.user.plan!=='pro'&&count.rows[0].n>=10)return j(res,403,'FREE_TOOL_LIMIT_REACHED');
 try{const {rows}=await q('INSERT INTO tools(id,server_id,name,description,url,params,method,write_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[randomUUID(),server.id,req.body.name.toLowerCase(),req.body.description,req.body.url,JSON.stringify(req.body.params),req.body.method||'GET',req.body.write_policy?JSON.stringify(req.body.write_policy):null]);
  await markDraftChanged(server.id);await recordActivation('tool_added',req.user.id,server.id);res.status(201).json({tool:rows[0]});
 }catch(e){return j(res,e.code==='23505'?409:500,e.code==='23505'?'DUPLICATE_TOOL_NAME':'TOOL_SAVE_FAILED');}
});
app.post('/api/openapi/plan',auth,async(req,res)=>{
 try{res.set('Cache-Control','no-store');return res.json(await planIntegration(req.body));}
 catch(e){return j(res,400,String(e?.message||'SOURCE_PLAN_FAILED').slice(0,120))}
});
app.post('/api/openapi/engineer-selection',auth,async(req,res)=>{
 try{res.set('Cache-Control','no-store');return res.json(await engineerSelection(req.user.id,req.body));}
 catch(e){return j(res,400,/^[A-Z][A-Z_0-9]{2,100}$/.test(e?.message)?e.message:'ENGINEER_SELECTION_FAILED')}
});
app.post('/api/servers/:id/preview-openapi',auth,async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 try{
  const {document,origin}=await resolveOpenapiInput(req.body);
  const preview=openapiPreview(document,req.body?.baseUrl);
  const count=await q('SELECT count(*)::int AS n FROM tools WHERE server_id=$1',[server.id]);
  const available=Math.max(0,(req.user.plan==='pro'?50:10)-count.rows[0].n);
  const writes=req.body?.include_write_candidates===true?openapiWriteCandidates(document,req.body?.baseUrl):undefined;
  return res.json({...preview,available,origin,...(writes?{write_candidates:writes}:{}),note:'Preview only: no server tools or published endpoints changed.'});
 }catch(e){return j(res,400,String(e?.message||'PREVIEW_FAILED').slice(0,120));}
});
app.post('/api/servers/:id/import-openapi',auth,async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 let entries,origin;
 try{
   const resolved=await resolveOpenapiInput(req.body);
   ({origin}=resolved);
   entries=openapiPreview(resolved.document,req.body?.baseUrl).tools;
   if(req.body?.expected_preview_hash!==undefined&&req.body.expected_preview_hash!==previewFingerprint(entries))throw Error('SOURCE_PLAN_CHANGED_REPREVIEW');
   const policies=req.body?.write_policies;
   if(policies!==undefined){
     if(!policies||typeof policies!=='object'||Array.isArray(policies)||Object.keys(policies).length>10)throw Error('INVALID_WRITE_POLICY_SELECTION');
     const candidates=openapiWriteCandidates(resolved.document,req.body?.baseUrl);
     for(const [name,write_policy] of Object.entries(policies)){
       const candidate=candidates.find(t=>t.name===name);
       if(!candidate)throw Error('SELECTED_WRITE_NOT_IN_SOURCE');
       const tool={...candidate,write_policy};const invalid=validateTool(tool);
       if(invalid)throw Error(invalid);
       entries.push(tool);
     }
   }
 }catch(e){return j(res,400,String(e?.message||'IMPORT_FAILED').slice(0,120));}
 const all_supported=entries.length;
 const selectedNames=req.body?.selected_tool_names;
 if(selectedNames!==undefined){
   if(!Array.isArray(selectedNames)||selectedNames.length<1||selectedNames.length>10||
      selectedNames.some(n=>typeof n!=='string'||n.length>60)||new Set(selectedNames).size!==selectedNames.length)
      return j(res,400,'INVALID_TOOL_NAME_SELECTION');
   entries=entries.filter(t=>selectedNames.includes(t.name));
   if(entries.length!==selectedNames.length)return j(res,400,'SELECTED_TOOL_NOT_IN_SOURCE');
 }
 if(!entries.length)return j(res,400,'NO_SUPPORTED_OPERATIONS_FOUND');
 let added=0;
 const existing=await q('SELECT count(*)::int n FROM tools WHERE server_id=$1',[server.id]);
 const capacity=Math.max(0,(req.user.plan==='pro'?50:10)-existing.rows[0].n);
 for(const tool of entries.slice(0,capacity)){
   if(validateTool(tool))continue;
   const out=await q('INSERT INTO tools(id,server_id,name,description,url,params,method,write_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(server_id,name) DO NOTHING RETURNING id',[randomUUID(),server.id,tool.name,tool.description,tool.url,JSON.stringify(tool.params),tool.method||'GET',tool.write_policy?JSON.stringify(tool.write_policy):null]);
   added+=out.rowCount;
   if(added>= (req.user.plan==='pro'?50:10))break;
 }
 if(added){await markDraftChanged(server.id);await recordActivation('tool_added',req.user.id,server.id);}
 res.json({found:all_supported,selected:entries.length,added,origin,skipped:entries.length-added});
});
app.post('/api/servers/:id/unpublish',auth,unpublishServer);
app.delete('/api/servers/:id/publish',serverResourceAuth('unpublish'),unpublishServer);
async function unpublishServer(req,res){
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 await q("UPDATE servers SET status='draft',published_snapshot=NULL,has_unpublished_changes=false,updated_at=now() WHERE id=$1",[server.id]);
 res.json({status:'draft',endpoint_disabled:true,slug:server.slug});
}
app.post('/api/servers/:id/publish',serverResourceAuth('publish'),async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const count=await q('SELECT count(*)::int AS n FROM tools WHERE server_id=$1',[server.id]);
 if(!count.rows[0].n)return j(res,400,'ADD_A_TOOL_FIRST');
 const visibility=req.body?.visibility==='private'?'private':'public';
 if(req.user.key_id&&visibility!=='private')return j(res,403,'SCOPED_PUBLISH_MUST_BE_PRIVATE');
 const oauthBinding=await q('SELECT 1 FROM server_oauth_bindings WHERE server_id=$1',[server.id]);
 if(oauthBinding.rowCount&&visibility!=='private')return j(res,409,'OAUTH_SERVER_MUST_REMAIN_PRIVATE');
 let published;try{published=await publishDraftServer(server.id,visibility);}catch(e){
  return j(res,['UPSTREAM_AUTH_REQUIRES_PRIVATE','UPSTREAM_KEY_HOST_MISMATCH','GITHUB_OAUTH_REQUIRES_API_GITHUB_COM_TOOLS','CONFLICTING_UPSTREAM_AUTH'].includes(e.message)?409:400,e.message||'PUBLISH_FAILED');
 }
 await recordActivation('server_published',req.user.id,server.id);
 res.json({server:published.server,published_revision:published.version,
   endpoint:(process.env.PUBLIC_URL||('https://'+req.get('host'))).replace(/\/$/,'')+'/mcp/'+server.slug});
});
app.patch('/api/tools/:id',auth,async(req,res)=>{
 const {rows}=await q('SELECT t.*,s.owner_id,s.status AS server_status FROM tools t JOIN servers s ON s.id=t.server_id WHERE t.id=$1 AND s.owner_id=$2',[req.params.id,req.user.id]);
 const tool=rows[0];if(!tool)return j(res,404,'TOOL_NOT_FOUND');
 if(tool.method!=='GET')return j(res,409,'WRITE_DEFINITION_IMMUTABLE_RECREATE');
 const input={name:req.body?.name??tool.name,description:req.body?.description??tool.description,
   url:req.body?.url??tool.url,method:'GET',params:req.body?.params??tool.params};
 const error=validateTool(input);if(error)return j(res,400,error);
 try{
   const updated=await q('UPDATE tools SET name=$1,description=$2,url=$3,params=$4 WHERE id=$5 RETURNING *',
     [input.name,input.description,input.url,JSON.stringify(input.params),tool.id]);
   await markDraftChanged(tool.server_id);
   res.json({tool:updated.rows[0],server_status:tool.server_status,unpublished_changes:tool.server_status==='published'});
 }catch(e){j(res,e.code==='23505'?409:500,e.code==='23505'?'DUPLICATE_TOOL_NAME':'TOOL_UPDATE_FAILED');}
});
app.delete('/api/tools/:id',auth,async(req,res)=>{
 const {rows}=await q('DELETE FROM tools t USING servers s WHERE t.id=$1 AND t.server_id=s.id AND s.owner_id=$2 RETURNING t.id,t.server_id',[req.params.id,req.user.id]);
 if(!rows.length)return j(res,404,'TOOL_NOT_FOUND');
 await markDraftChanged(rows[0].server_id);
 res.json({deleted:true,tool_id:rows[0].id,unpublished_changes:true});
});
app.post('/api/tools/:id/test',auth,async(req,res)=>{
 const {rows}=await q('SELECT t.*,s.owner_id FROM tools t JOIN servers s ON s.id=t.server_id WHERE t.id=$1 AND s.owner_id=$2',[req.params.id,req.user.id]);const tool=rows[0];if(!tool)return j(res,404,'TOOL_NOT_FOUND');
 if(tool.method!=='GET')return j(res,400,'READONLY_TEST_REQUIRES_GET');
 const started=Date.now();try{const source=toolUrl(tool,req.body?.args||{}),server=await ownedServer(tool.server_id,req.user.id),data=await guardedManagedGet(server,req.user,source);await recordActivation('tool_test_succeeded',req.user.id,tool.server_id);res.json({ok:true,source,duration_ms:Date.now()-started,response:data.body.slice(0,16000)});}
 catch(e){res.status(422).json({ok:false,error:e.message,duration_ms:Date.now()-started});}
});
app.get('/api/servers/:id/usage',auth,async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const {rows}=await q("SELECT count(*)::int AS calls,count(*) FILTER(WHERE success)::int AS successes,coalesce(round(avg(duration_ms)),0)::int AS avg_ms,count(DISTINCT date_trunc('day',created_at))::int AS active_days FROM tool_events WHERE server_id=$1 AND created_at>now()-interval '30 days'",[server.id]);res.json({usage:rows[0]});
});
app.get('/api/servers/:id/diagnostics',auth,async(req,res)=>{
 const server=await ownedServer(req.params.id,req.user.id);
 if(!server)return j(res,404,'SERVER_NOT_FOUND');
 const [summary,perTool,perError,recent]=await Promise.all([
  q(`SELECT count(*)::int calls,count(*) FILTER(WHERE success)::int success,
   coalesce(round(avg(duration_ms)),0)::int avg_ms,
   coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)),0)::int p95_ms
   FROM tool_events WHERE server_id=$1 AND created_at>now()-interval '30 days'`,[server.id]),
  q(`SELECT tool_name,count(*)::int calls,count(*) FILTER(WHERE success)::int success,
   coalesce(round(avg(duration_ms)),0)::int avg_ms
   FROM tool_events WHERE server_id=$1 AND created_at>now()-interval '30 days'
   GROUP BY tool_name ORDER BY calls DESC,tool_name LIMIT 30`,[server.id]),
  q(`SELECT error_code,count(*)::int calls FROM tool_events WHERE server_id=$1 AND success=false AND created_at>now()-interval '30 days'
   GROUP BY error_code ORDER BY calls DESC LIMIT 15`,[server.id]),
  q(`SELECT id,tool_name,success,error_code,upstream_status,duration_ms,created_at
   FROM tool_events WHERE server_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50`,[server.id])
 ]);
 res.json({window:'rolling_30_days',summary:summary.rows[0],tools:perTool.rows,errors:perError.rows,
  recent:recent.rows,redacted:true,note:'Owner-only observed executions; never stores arguments, bodies, tokens, hostnames or request URLs. Tests from the Studio playground are not counted as managed MCP invocations.'});
});
app.get('/api/keys',auth,async(req,res)=>{
 const {rows}=await q('SELECT id,prefix,label,created_at,revoked_at,scopes,expires_at,oauth_client_id,oauth_resource,oauth_refresh_expires_at,(oauth_refresh_hash IS NOT NULL AND oauth_refresh_expires_at>now() AND revoked_at IS NULL) AS renewable FROM api_keys WHERE owner_id=$1 ORDER BY created_at DESC',[req.user.id]);res.json({keys:rows});
});
app.post('/api/keys',auth,async(req,res)=>{
 let grant;try{grant=keyGrant(req.body||{});}catch(e){return j(res,400,e.message);}
 for(const scope of grant.scopes||[]){if(!operationGrant(scope))continue;if(workspaceContextProject(scope)){if(!await workspaceContextGrantOwned(req.user.id,scope,q))return j(res,403,'OPERATION_GRANT_NOT_OWNED');continue;}const parts=scope.split(':');const sid=parts[0]==='studio'?parts[3]:parts[2];if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(sid)||!await ownedServer(sid,req.user.id))return j(res,403,'OPERATION_GRANT_NOT_OWNED');if(parts[0]==='managed'&&!(await q("SELECT 1 FROM tools WHERE server_id=$1 AND name=$2 AND method IN ('POST','PUT','PATCH','DELETE')",[sid,parts[3]])).rowCount)return j(res,400,'WRITE_OPERATION_NOT_FOUND');}
 const secret='fdy_'+token(),prefix=secret.slice(0,12);
 const {rows}=await q("INSERT INTO api_keys(id,owner_id,token_hash,prefix,label,scopes,expires_at) VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $7::integer IS NULL THEN NULL ELSE now()+$7::integer*interval '1 second' END) RETURNING id,prefix,label,created_at,scopes,expires_at",[randomUUID(),req.user.id,sha(secret),prefix,string(req.body?.label,50)||'Developer key',grant.scopes,grant.expiresIn]);
 await recordActivation('api_key_created',req.user.id);
 res.status(201).json({key:rows[0],secret});
});
app.delete('/api/keys/:id',auth,async(req,res)=>{
 const out=await q('UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);res.json({revoked:out.rowCount>0});
});
app.get('/api/billing',auth,(req,res)=>res.json({plan:req.user.plan,checkout_available:!!(stripe&&process.env.STRIPE_PRICE_ID&&process.env.STRIPE_WEBHOOK_SECRET)}));
app.post('/api/billing/checkout',auth,async(req,res)=>{
 if(!stripe||!process.env.STRIPE_PRICE_ID||!process.env.STRIPE_WEBHOOK_SECRET)return j(res,503,'BILLING_NOT_CONFIGURED');
 try{
 const base=(process.env.PUBLIC_URL||('https://'+req.get('host'))).replace(/\/$/,'');
 const origin=new URL(base);if(origin.protocol!=='https:')throw Error('Invalid public URL');
 const catalog={...(agentCatalog()||{}),'foundry-pro':process.env.STRIPE_PRICE_ID};
 return res.json(await agentCheckout(pool,stripe,req.user,'foundry-pro',catalog,origin.origin,{foundry:true}));
 }catch(e){return j(res,['EXISTING_SUBSCRIPTION','PENDING_CHECKOUT'].includes(e.code)?409:502,e.code==='EXISTING_SUBSCRIPTION'?'MANAGE_EXISTING_SUBSCRIPTION':e.code==='PENDING_CHECKOUT'?'PENDING_CHECKOUT':'CHECKOUT_UNAVAILABLE');}
});
// Commercial agent checkout uses the existing account, Stripe and session authority.
app.get('/api/billing/agents',auth,async(req,res)=>{
 const catalog=agentCatalog();
 if(!stripe||!catalog||!process.env.STRIPE_WEBHOOK_SECRET)return j(res,503,'AGENT_BILLING_NOT_CONFIGURED');
 try{const subscriptions=req.user.stripe_customer_id?await allCustomerSubscriptions(stripe,req.user.stripe_customer_id):[];return res.json({available_plans:Object.keys(catalog),entitlements:deriveAgentEntitlements(subscriptions,catalog),source:'stripe_current_subscription_state'});}catch{return j(res,502,'AGENT_ENTITLEMENTS_UNAVAILABLE');}
});
app.post('/api/billing/agents/checkout',auth,async(req,res)=>{
 const catalog=agentCatalog(),plan=req.body?.plan;
 if(!stripe||!catalog||!process.env.STRIPE_WEBHOOK_SECRET||!process.env.PUBLIC_URL)return j(res,503,'AGENT_BILLING_NOT_CONFIGURED');
 if(typeof plan!=='string'||!Object.hasOwn(catalog,plan))return j(res,400,'INVALID_AGENT_PLAN');
 try{const base=new URL(process.env.PUBLIC_URL);if(base.protocol!=='https:')throw Error('Invalid public URL');return res.json(await agentCheckout(pool,stripe,req.user,plan,catalog,base.origin,{foundryPrice:process.env.STRIPE_PRICE_ID}));}catch(e){return j(res,['EXISTING_SUBSCRIPTION','PENDING_CHECKOUT'].includes(e.code)?409:502,e.code==='EXISTING_SUBSCRIPTION'?'MANAGE_EXISTING_SUBSCRIPTION':e.code==='PENDING_CHECKOUT'?'PENDING_CHECKOUT':'CHECKOUT_UNAVAILABLE');}
});
app.post('/api/billing/agents/portal',auth,async(req,res)=>{
 if(!stripe||!process.env.PUBLIC_URL)return j(res,503,'AGENT_BILLING_NOT_CONFIGURED');
 if(!req.user.stripe_customer_id)return j(res,409,'NO_BILLING_CUSTOMER');
 try{const base=new URL(process.env.PUBLIC_URL);if(base.protocol!=='https:')throw Error('Invalid public URL');return res.json(await agentPortal(stripe,req.user.stripe_customer_id,base.origin));}catch{return j(res,502,'PORTAL_UNAVAILABLE');}
});
// Product workspace authorization uses current authoritative Stripe state on every paid call.
app.get('/api/billing/agents/workspace/:product',auth,async(req,res)=>{
 const product=req.params.product;if(!Object.hasOwn(AGENT_OPERATIONS,product))return j(res,404,'AGENT_NOT_FOUND');
 res.set('Cache-Control','no-store');
 const catalog=agentCatalog();if(!stripe||!catalog)return j(res,503,'AGENT_BILLING_NOT_CONFIGURED');
 try{const access=deriveAgentEntitlements(req.user.stripe_customer_id?await allCustomerSubscriptions(stripe,req.user.stripe_customer_id):[],catalog);if(!access[product])return j(res,403,'PRODUCT_SUBSCRIPTION_REQUIRED');
 const {rows}=await q('SELECT id,operation,status,result,created_at,completed_at FROM agent_workspace_runs WHERE account_id=$1 AND product=$2 ORDER BY created_at DESC LIMIT 20',[req.user.id,product]);
 const usage=await agentWorkspaceUsage(q,req.user.id,product,access[product]);
 return res.json({product,tier:access[product],operations:AGENT_OPERATIONS[product],runs:rows,...usage});}catch{return j(res,502,'AGENT_WORKSPACE_UNAVAILABLE');}
});
app.post('/api/billing/agents/workspace/:product/run',auth,async(req,res)=>{
 const product=req.params.product,operation=req.body?.operation,args=req.body?.arguments;
 const catalog=agentCatalog();if(!stripe||!catalog)return j(res,503,'AGENT_BILLING_NOT_CONFIGURED');
 if(!Object.hasOwn(AGENT_OPERATIONS,product)||!AGENT_OPERATIONS[product].includes(operation)||!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16000)return j(res,400,'INVALID_AGENT_REQUEST');
 res.set('Cache-Control','no-store');let id;
 try{const access=deriveAgentEntitlements(req.user.stripe_customer_id?await allCustomerSubscriptions(stripe,req.user.stripe_customer_id):[],catalog);if(!allowedAgentOperation(access,product,operation))return j(res,403,'PRODUCT_SUBSCRIPTION_REQUIRED');
 id=await reserveAgentWorkspaceRun(pool,req.user.id,product,access[product],operation);
 const result=await runAgentOperation({product,operation,args});
 const completed=await q("UPDATE agent_workspace_runs SET status='completed',result=$1::jsonb,completed_at=now() WHERE id=$2 AND account_id=$3 AND status='running' AND created_at>now()-interval '5 minutes'",[JSON.stringify(result),id,req.user.id]);if(!completed.rowCount)throw Error('AGENT_RUN_LEASE_EXPIRED');
 return res.json({id,product,result});}catch(e){if(e.code==='AGENT_MONTHLY_LIMIT')return res.status(429).json({error:e.code,usage:e.usage});if(id)await q("UPDATE agent_workspace_runs SET status='failed',completed_at=now() WHERE id=$1 AND account_id=$2 AND status='running'",[id,req.user.id]).catch(()=>{});return j(res,502,'AGENT_OPERATION_UNAVAILABLE');}
});
// Serve the exact, versioned official Registry manifest from one SSOT file.
const officialRegistryManifest=JSON.parse(readFileSync(new URL('../server.json',import.meta.url),'utf8'));
app.get('/server.json',(_req,res)=>res.json(officialRegistryManifest));
app.get('/.well-known/mcp/server.json',(req,res)=>res.redirect(307,'/server.json'));
const officialServerCard=buildServerCard(officialRegistryManifest,MCP_PROTOCOL_VERSION);
mountServerCardRoutes(app,officialServerCard);
const officialAICatalog=buildAICatalog('https://mcp.noetfield.com/mcp/foundry/server-card');
mountAICatalogRoute(app,officialAICatalog);
// Exact generated installation package from PLUGIN; no extra service or credentials.
const pluginKit=compileIntegration(JSON.parse(readFileSync(new URL('./plugin-kit/capability.json',import.meta.url),'utf8')));
app.get('/agent-kit',(_req,res)=>res.redirect(302,'/agent-kit/connect.html'));
const operationalKit=renderOperational(JSON.parse(readFileSync(new URL('./plugin-kit/operational.json',import.meta.url),'utf8')));
app.get('/agent-kit/operational',(_req,res)=>res.redirect(302,'/agent-kit/operational/connect.html'));
app.get('/agent-kit/operational/:file',(req,res)=>{
 const file=req.params.file;
 if(!Object.hasOwn(operationalKit,file))return j(res,404,'KIT_FILE_NOT_FOUND');
 res.set('Cache-Control','no-cache');res.type(file.endsWith('.md')?'text/plain':file.split('.').at(-1));res.send(operationalKit[file]);
});
app.get('/agent-kit/:file',(req,res)=>{
 const file=req.params.file;
 if(!Object.hasOwn(pluginKit,file))return j(res,404,'KIT_FILE_NOT_FOUND');
 res.set('Cache-Control','no-cache');res.type(file.endsWith('.md')?'text/plain':file.split('.').at(-1));res.send(pluginKit[file]);
});
app.use('/api/workflows',workflowRouter());
app.use('/api/organizations',organizationRouter());
// Render public provider starter metadata from the same source as /api/provider-templates.
function escapeCatalogText(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
app.get(['/marketplace','/marketplace.html'],(_req,res)=>{
 const cards=providerCatalog().map(p=>'<article class="integration-card" data-curated-kind="'+(p.auth==='none'?'starter':'connection')+'" data-provider-starter="'+escapeCatalogText(p.id)+'"><div class="integration-card-top"><span class="integration-state starter">'+(p.auth==='none'?'Public API starter':'Connection starter')+'</span></div><span class="integration-type">'+escapeCatalogText(p.category)+'</span><h3>'+escapeCatalogText(p.name)+'</h3><p>'+escapeCatalogText((p.write_count?p.read_count+' reads · '+p.write_count+' authorized action(s). ':p.tool_count+' read-only tools. ')+p.credential+(p.optional_resource_actions?' Select a resource during setup to enable authorized actions.':''))+'</p><a href="/?provider='+encodeURIComponent(p.id)+'#studio">Create integration ↗</a><a href="'+escapeCatalogText(p.docs)+'" target="_blank" rel="noopener noreferrer">Official API docs ↗</a></article>').join('');
 const page=readFileSync(path.join(ROOT,'marketplace.html'),'utf8');
 res.set('Cache-Control','no-cache').type('html').send(page.replace('<div id="curated-starters"', '<div id="provider-catalog-server" class="integration-starters" data-catalog-source="providerCatalog">'+cards+'</div><div id="curated-starters"'));
});
app.use(express.static(ROOT,{extensions:['html'],maxAge:'5m',setHeaders(res,file){if(file.endsWith('.html'))res.setHeader('Cache-Control','no-cache');}}));
app.use((err,req,res,next)=>{console.error('request_error',err?.message);if(res.headersSent)return next(err);return j(res,500,'INTERNAL_ERROR');});
let startupReady=false;
try{
await initDb();
if(process.env.HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT&&!process.env.HEAD_AGENT_OWNER_ID){
  try{const {lookupHeadOwner}=await import('./head-agent-owner-lookup.mjs');const result=await lookupHeadOwner(q,process.env);console.log(JSON.stringify({event:'HEAD_AGENT_OWNER_LOOKUP',...result}));}catch{console.log(JSON.stringify({event:'HEAD_AGENT_OWNER_LOOKUP',status:'LOOKUP_FAILED'}));}
}
await initNativeChat();
await initManagedInference();
await initWorkspaceAssets();
await initWorkflows();
await initOrganizations();
if(!edgeKey)startWorkflowRecovery();
startupReady=true;
}catch(error){
 const classified=classifyFoundryDatabaseStartup(error);
 console.error(JSON.stringify({event:'foundry_startup_failure',...classified}));
 const signal=await createBoundedStartupFailureServer({error,edgeKey,port:Number(port)}).catch(()=>null);
 if(signal)await signal.done;
 await pool.end().catch(()=>{});
 process.exitCode=1;
}
// Prospect research is a commercial convenience, never a blocker for existing
// customer MCP endpoints, payments, or the public site. Retry seeding after the
// database/CRM issue is diagnosed; do not pretend the CRM was populated.
if(startupReady)app.listen(port,'0.0.0.0',()=>{
  console.log(JSON.stringify({event:'listening',product:'mcp-foundry',port,version:SERVER_VERSION,protocol:MCP_PROTOCOL_VERSION}));
  if(process.env.FOUNDRY_COMMISSION_F_BOOTSTRAP==='once')void commissionFounderOperator().catch(e=>console.error(JSON.stringify({event:'founder_operator_commission_failed',error:String(e?.message||'UNKNOWN').slice(0,180)})));
  if(process.env.HEAD_AGENT_COMMISSION_RUN_ID)void import('./head-agent-commission.mjs').then(m=>m.commission()).catch(()=>console.log(JSON.stringify({event:'HEAD_AGENT_COMMISSION_FAILED',reason:'COMMISSION_EXCEPTION'})));
  if(process.env.HEAD_AGENT_READBACK_MISSION_ID)void import('./head-agent-readback.mjs').then(m=>m.readback()).catch(()=>console.log('HEAD_AGENT_READBACK_FAILED'));
  // CRM research is optional. Do not delay startup on seed locks or errors.
  void seedProspectAccounts().catch(error=>{
    console.error('prospect_seed_failed',String(error?.code||error?.message||'UNKNOWN'));
  });
});
