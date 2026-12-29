import {DurableObject} from 'cloudflare:workers';
import {FoundryBootGate,unavailableResponse} from './src/foundry-boot-gate.mjs';
import {translate,decodeRow} from './src/pg-sqlite.mjs';
import {admitNativeSchedule,validScheduleAdmission} from './src/native-schedule-sqlite.mjs';
import {createCommerceAdmission,isCommerceRead,isCommerceRequest,commerceResponse} from './src/commerce-edge.mjs';
import registryManifest from './server.json' with {type:'json'};
const terminalStartupStatus=s=>s==='DATABASE_QUOTA_BLOCKED'||s==='DATABASE_AUTH_BLOCKED';
class TerminalStartupFailure extends Error{constructor(status){super('Terminal startup hold');this.status=status;}}
const PORT=3000,ORIGIN='https://mcp.noetfield.com';
const ENV_NAMES=['FOUNDRY_ADMIN_TOKEN','FOUNDRY_AUTH_FROM','FOUNDRY_GITHUB_CLIENT_ID','FOUNDRY_GITHUB_CLIENT_SECRET','GITHUB_OAUTH_CLIENT_ID','GITHUB_OAUTH_CLIENT_SECRET','FOUNDRY_GOOGLE_AGENT_CLIENT_ID','FOUNDRY_GOOGLE_AGENT_CLIENT_SECRET','FOUNDRY_GOOGLE_AUTH_ORIGIN','FOUNDRY_GOOGLE_CLIENT_ID','FOUNDRY_GOOGLE_CLIENT_SECRET','FOUNDRY_MANAGED_OPENROUTER_KEY','FOUNDRY_OAUTH_ENCRYPTION_KEY','FOUNDRY_OUTBOUND_OAUTH_PROVIDERS_JSON','FOUNDRY_RESEND_API_KEY','FOUNDRY_UPSTREAM_ENCRYPTION_KEY','HEAD_AGENT_BRIDGE_KEY','HEAD_AGENT_OWNER_ID','HEAD_AGENT_OWNER_LOOKUP_EMAIL','HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT','JUDGEME_CLIENT_ID','JUDGEME_CLIENT_SECRET','STRIPE_WEBHOOK_SECRET','STRIPE_SECRET_KEY','STRIPE_PRICE_ID','OPENAI_APPS_CHALLENGE','FOUNDRY_OPENAI_PLUGIN_REDIRECT_URI','FOUNDRY_MANAGED_DEEPSEEK_KEY','FOUNDRY_MANAGED_CF_TOKEN','FOUNDRY_MANAGED_CF_ACCOUNT_ID','STRIPE_LEAD_STARTER_PRICE_ID','STRIPE_LEAD_PROFESSIONAL_PRICE_ID','STRIPE_LEAD_BUSINESS_PRICE_ID','STRIPE_SALES_STARTER_PRICE_ID','STRIPE_SALES_PROFESSIONAL_PRICE_ID','STRIPE_SALES_BUSINESS_PRICE_ID','STRIPE_COMBINED_PROFESSIONAL_PRICE_ID'];
export class FoundryRuntime extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.starting=null;this.alarmRunning=false;this.bootGate=new FoundryBootGate(ctx.storage);this.commerceAdmission=createCommerceAdmission();/* Only actual Container work in ready() resets inactivity. */}
 async ready(allowStart){
  const c=this.ctx.container;
  if(!c.running){
   if(!allowStart)throw Error('Container stopped before readiness');
   const e={PORT:String(PORT),NODE_ENV:'production',PUBLIC_URL:ORIGIN,FOUNDRY_DB_MODE:'do-sqlite',FOUNDRY_EDGE_INTERNAL_KEY:this.env.FOUNDRY_EDGE_INTERNAL_KEY,GIT_COMMIT_SHA:this.env.FOUNDRY_RELEASE_SHA};
   for(const name of ENV_NAMES)if(typeof this.env[name]==='string'&&this.env[name])e[name]=this.env[name];
   if(!e.FOUNDRY_EDGE_INTERNAL_KEY||!e.FOUNDRY_OAUTH_ENCRYPTION_KEY||!e.FOUNDRY_UPSTREAM_ENCRYPTION_KEY)throw Error('Runtime configuration missing');
   c.start({image:c.images.base,instance:'lite',enableInternet:true,env:e});
  }
  await c.setInactivityTimeout(150000);
  for(let i=0;i<180;i++){
   // Cloudflare running is true while starting; false means stopped or failed.
   // Exit early without treating the generic failure as a database diagnosis.
   if(!c.running)throw Error('Container stopped during readiness');
   let terminal=null;
   try{const r=await c.getTcpPort(PORT).fetch('http://container/healthz',{headers:{'x-foundry-edge-key':this.env.FOUNDRY_EDGE_INTERNAL_KEY},signal:AbortSignal.timeout(2000)});
    const status=r.headers.get('X-Foundry-Startup-Status');
    if(r.status===503&&r.headers.get('X-Foundry-Startup-Protocol')==='foundry-private-startup-v1'&&terminalStartupStatus(status))terminal=status;
    const ok=r.ok;await r.body?.cancel();if(ok)return;
   }catch{}
   if(terminal)throw new TerminalStartupFailure(terminal);
   await scheduler.wait(500);
  }
  throw Error('Container unavailable');
 }
 async ensure(){
  this.starting??=(async()=>{
   const allowStart=await this.bootGate.admit(!this.ctx.container.running);
   try{await this.ready(allowStart);await this.bootGate.bootReady();}
   catch(e){await this.bootGate.bootFailed(e instanceof TerminalStartupFailure?e.status:null);}
  })().finally(()=>this.starting=null);
  await this.starting;
 }
 async schedule(when){await this.bootGate.schedule(when);}
 async alarm(){
  if(this.alarmRunning)return;
  this.alarmRunning=true;
  try{
   const ticket=await this.bootGate.beginAlarm();if(!ticket)return;
   await this.ensure();
   const r=await this.ctx.container.getTcpPort(PORT).fetch('http://container/__edge/recovery',{method:'POST',headers:{'x-foundry-edge-key':this.env.FOUNDRY_EDGE_INTERNAL_KEY}});
   if(!r.ok)throw Error('Recovery unavailable');
   const p=await r.json();
   const next=p.running?Date.now()+10000:p.next_at?Math.max(Date.now()+1000,new Date(p.next_at).getTime()):null;
   if(next!==null&&!Number.isFinite(next))throw Error('Recovery deadline unavailable');
   await this.bootGate.finishAlarm(ticket,next);
  }catch{await this.bootGate.failAlarm();}
  finally{this.alarmRunning=false;}
 }
 async dbQuery(req){
  if(req.method!=='POST'||!this.env.FOUNDRY_EDGE_INTERNAL_KEY||req.headers.get('x-foundry-edge-key')!==this.env.FOUNDRY_EDGE_INTERNAL_KEY)return new Response('Not found',{status:404});
  const body=await req.json();
  if(body?.operation==='native-schedule-admission-v1'){
   if(Object.keys(body).sort().join(',')!=='args,operation'||!Array.isArray(body.args)||body.args.length!==2||!validScheduleAdmission(...body.args))return Response.json({error:'INVALID_QUERY'},{status:400});
   try{
    const admitted=this.ctx.storage.transactionSync(()=>admitNativeSchedule((sql,args)=>this.ctx.storage.sql.exec(sql,...args).toArray(),...body.args));
    return Response.json({admitted});
   }catch{return Response.json({error:'DB_ERROR'},{status:500});}
  }
  const {sql,args=[]}=body;
  if(typeof sql!=='string'||sql.length>200000||!Array.isArray(args))return Response.json({error:'INVALID_QUERY'},{status:400});
  let rows=[],rowCount=0;
  try{
   for(const st of translate(sql,args)){
    try{
     const cur=this.ctx.storage.sql.exec(st.sql,...st.args);
     const got=cur.toArray().map(decodeRow);
     if(got.length||/^(SELECT|WITH)/i.test(st.sql.trim())||/RETURNING/i.test(st.sql)){rows=got;rowCount=got.length;}
     else rowCount=cur.rowsWritten??rowCount;
    }catch(e){if(/duplicate column/i.test(e.message))continue;throw e;}
   }
  }catch(e){return Response.json({error:'DB_ERROR',message:String(e.message).slice(0,300)},{status:500});}
  return Response.json({rows,rowCount});
 }
 async passiveHealth(req){
  if(!['GET','HEAD'].includes(req.method))return new Response('Not found',{status:404});
  const held=await this.bootGate.peekUnavailable();if(held)return unavailableResponse(held);
  // Health is an observation, not a start or alarm reservation. An asleep
  // container is not healthy, and no readback can claim application readiness.
  if(!this.ctx.container?.running)return Response.json({ok:false,error:'RUNTIME_NOT_RUNNING'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'30','X-Foundry-Availability':'asleep'}});
  if(this.starting)return unavailableResponse(null);
  try{
   const r=await this.ctx.container.getTcpPort(PORT).fetch('http://container/healthz',{method:req.method,headers:{'x-foundry-edge-key':this.env.FOUNDRY_EDGE_INTERNAL_KEY},signal:AbortSignal.timeout(2000)});
   if(!r.ok){await r.body?.cancel();return unavailableResponse(null);}
   const out=new Response(r.body,r);out.headers.set('Cache-Control','no-store');out.headers.delete('X-Foundry-Startup-Protocol');out.headers.delete('X-Foundry-Startup-Status');return out;
  }catch{return unavailableResponse(null);}
 }
 async fetch(req){
  const edgePath=new URL(req.url).pathname;
  // These exact public reads never touch the Container or boot/schedule state.
  // The recommendation POST uses the same finite admission bucket before
  // falling through to its existing authenticated/validated HTTP application.
  if(isCommerceRequest(req.method,edgePath)){
   const decision=this.commerceAdmission(req.headers.get('cf-connecting-ip')||'127.0.0.1');
   if(!decision.allowed||isCommerceRead(req.method,edgePath))return commerceResponse(req.method,decision);
  }
  if(edgePath==='/healthz')return this.passiveHealth(req);
  if(edgePath==='/__db/query')return this.dbQuery(req);
  if(edgePath==='/__edge/stop'||edgePath==='/__edge/kick'){
   if(req.method!=='POST'||!this.env.FOUNDRY_EDGE_PROBE_KEY||req.headers.get('x-cf349-probe')!==this.env.FOUNDRY_EDGE_PROBE_KEY)return new Response('Not found',{status:404});
   if(edgePath==='/__edge/stop'){
    if(this.ctx.container.running)await this.ctx.container.destroy();
    return new Response('stopped');
   }
   if(this.starting||this.alarmRunning)return new Response('Recovery busy',{status:409,headers:{'Cache-Control':'no-store'}});
   await this.bootGate.kick();return new Response('scheduled');
  }
  try{await this.ensure();}catch(e){return unavailableResponse(e);}
  const u=new URL(req.url);u.protocol='http:';u.host='container';
  const f=new Request(u,req);
  for(const k of ['host','x-foundry-edge-key','x-forwarded-host','x-forwarded-proto','x-forwarded-for','x-cf349-probe'])f.headers.delete(k);
  f.headers.set('x-foundry-edge-key',this.env.FOUNDRY_EDGE_INTERNAL_KEY);
  f.headers.set('x-forwarded-proto','https');f.headers.set('x-forwarded-for',req.headers.get('cf-connecting-ip')||'127.0.0.1');
  const r=await this.ctx.container.getTcpPort(PORT).fetch(f);
  // Only operations that can create or mutate workflow work need a durable wake.
  // Rejected requests, draft editing and discovery must not manufacture a
  // recovery alarm. Existing accepted run/trigger mutation paths retain it.
  if(r.ok&&((req.method==='POST'&&/^\/api\/workflows\/(?:hooks\/[^/]+|runs\/[^/]+\/(?:resume|cancel)|[^/]+\/(?:runs|triggers(?:\/[^/]+\/events)?))\/?$/.test(edgePath))||(req.method==='DELETE'&&/^\/api\/workflows\/[^/]+\/triggers\/[^/]+\/?$/.test(edgePath))))await this.schedule(Date.now()+10000);
  return r;
 }
}
export default{async fetch(req,env){
 const u=new URL(req.url),privateProbe=env.FOUNDRY_EDGE_PROBE_KEY&&req.headers.get('x-cf349-probe')===env.FOUNDRY_EDGE_PROBE_KEY;
 if(u.hostname!=='mcp.noetfield.com'&&!privateProbe)return new Response('Not found',{status:404});
 if(u.protocol!=='https:'&&(/^\/api\/(?:external-mcp|secure-access)(?:\/|$)/i.test(u.pathname)||/^\/api\/keys\/?$/i.test(u.pathname))){
  return new Response('HTTPS required',{status:403,headers:{'Cache-Control':'no-store'}});
 }
 if(!env.FOUNDRY_EDGE_ACTIVE&&!privateProbe&&u.pathname!=='/__db/query')return new Response('Not ready',{status:503});
 // The exact static registry is an existing public discovery surface. It
 // needs no Container, owner data or parallel MCP engine.
 if(['GET','HEAD'].includes(req.method)&&u.pathname==='/server.json')return new Response(req.method==='HEAD'?null:JSON.stringify(registryManifest),{headers:{'Content-Type':'application/json','Cache-Control':'no-cache','X-Foundry-Runtime':'cloudflare'}});
 if(['GET','HEAD'].includes(req.method)&&u.pathname==='/.well-known/mcp/server.json')return new Response(null,{status:307,headers:{Location:'/server.json','X-Foundry-Runtime':'cloudflare'}});
 if(u.pathname.startsWith('/__edge/')){
  if(!privateProbe||!['/__edge/stop','/__edge/kick'].includes(u.pathname)||req.method!=='POST')return new Response('Not found',{status:404});
 }
 try{const r=await env.FOUNDRY.getByName('primary').fetch(req);const out=new Response(r.body,r);out.headers.set('X-Foundry-Runtime','cloudflare');return out;}catch{return new Response('Foundry temporarily unavailable',{status:503,headers:{'Retry-After':'30','Cache-Control':'no-store'}});}
}};
