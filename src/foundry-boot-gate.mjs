// Existing Foundry Durable Object storage only. No provider, new queue or key.
const KEY='foundry-runtime-boot-gate-v1';
const terminalStartupStatus=s=>s==='DATABASE_QUOTA_BLOCKED'||s==='DATABASE_AUTH_BLOCKED';
const LIMIT=3,BACKOFF=[60_000,300_000];
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const empty=()=>({version:1,mode:'ready',attempts:0,recoveryFailures:0,retryAt:null,pendingAt:null,inFlightAt:null,inFlightGeneration:null,generation:0,terminalStatus:null});
export class FoundryUnavailable extends Error{
 constructor(status,retryAfter){super(status);this.status=status;this.retryAfter=retryAfter;}
}
export function unavailableResponse(e){
 const known=e instanceof FoundryUnavailable;
 return new Response(known&&e.status==='RECOVERY_HOLD'?'Foundry recovery held pending authorized operator action':'Foundry temporarily unavailable',{status:503,headers:{'Retry-After':String(known?e.retryAfter:60),'Cache-Control':'no-store','X-Foundry-Availability':known&&e.status==='RECOVERY_HOLD'?'recovery-hold':'degraded'}});
}
export class FoundryBootGate{
 constructor(storage,now=()=>Date.now()){this.storage=storage;this.now=now;this.state=null;this.tail=Promise.resolve();}
 serial(fn){const p=this.tail.then(async()=>{await this.load();return fn();});this.tail=p.catch(()=>{});return p;}
 async load(){
  if(this.state)return;
  const previous=await this.storage.get(KEY);
  if(previous===undefined){
   const legacy=await this.storage.getAlarm();
   this.state=empty();
   if(validTime(legacy))this.state.pendingAt=legacy;
   await this.persist(this.state);
  }else{
   if(previous?.version!==1||!['ready','booting','backoff','hold'].includes(previous.mode)||
      !Number.isInteger(previous.attempts)||previous.attempts<0||previous.attempts>LIMIT||
      !Number.isInteger(previous.recoveryFailures)||previous.recoveryFailures<0||previous.recoveryFailures>LIMIT||
      !Number.isSafeInteger(previous.generation)||previous.generation<0||
      !(previous.pendingAt===null||validTime(previous.pendingAt))||!(previous.inFlightAt===null||validTime(previous.inFlightAt))||!(previous.inFlightGeneration===null||Number.isSafeInteger(previous.inFlightGeneration))||((previous.inFlightAt===null)!==(previous.inFlightGeneration===null))||!(previous.retryAt===null||validTime(previous.retryAt))||
      (previous.mode==='backoff'&&!validTime(previous.retryAt))||
      (previous.terminalStatus!=null&&(!terminalStartupStatus(previous.terminalStatus)||previous.mode!=='hold')))throw new FoundryUnavailable('RECOVERY_HOLD',900);
   this.state=previous;
  }
  // A prior DO died after recording a startup attempt. Do not immediately
  // repeat that wake on reconstruction; persist bounded recovery state.
  if(this.state.inFlightAt!==null){
   const original=this.state;
   const pendingAt=Math.min(original.pendingAt??original.inFlightAt,original.inFlightAt);
   await this.patch({pendingAt,inFlightAt:null,inFlightGeneration:null});
   // A process interrupted during recovery must not turn its pending alarm into
   // a limitless series of new starts. A prior boot failure is counted once.
   if(original.mode==='ready'){
    const n=Math.min(LIMIT,original.recoveryFailures+1);
    await this.patch(n>=LIMIT?{recoveryFailures:n,mode:'hold',retryAt:null}:{recoveryFailures:n,mode:'backoff',retryAt:this.now()+BACKOFF[n-1]});
   }
  }
  if(this.state.mode==='booting')await this.failBoot();
  else if(previous?.inFlightAt!==null&&previous?.inFlightAt!==undefined)await this.arm();
 }
 // A passive health observation neither initializes state nor grants a wake.
 async peekUnavailable(){
  const s=await this.storage.get(KEY);
  if(s===undefined)return null;
  if(s?.version!==1||!['ready','booting','backoff','hold'].includes(s.mode)||s.mode==='hold')return new FoundryUnavailable('RECOVERY_HOLD',900);
  if(s.mode==='booting')return new FoundryUnavailable('RECOVERY_BACKOFF',1);
  if(s.mode==='backoff'&&(!validTime(s.retryAt)||s.retryAt>this.now()))return new FoundryUnavailable('RECOVERY_BACKOFF',validTime(s.retryAt)?Math.max(1,Math.ceil((s.retryAt-this.now())/1000)):60);
  return null;
 }
 async persist(next){await this.storage.put(KEY,next);this.state=next;}
 async patch(updates){await this.persist({...this.state,...updates});}
 async arm(){
  const s=this.state,old=await this.storage.getAlarm();
  const due=s.mode==='backoff'&&s.inFlightAt!==null?Math.min(s.pendingAt??s.inFlightAt,s.inFlightAt):s.pendingAt;
  if(s.mode==='hold'||due===null){if(old!==null)await this.storage.deleteAlarm();return;}
  const when=Math.max(this.now()+1000,due,s.retryAt??0);
  if(old!==when)await this.storage.setAlarm(when);
 }
 error(){
  const s=this.state;
  if(s.mode==='hold')return new FoundryUnavailable('RECOVERY_HOLD',900);
  return new FoundryUnavailable('RECOVERY_BACKOFF',Math.max(1,Math.ceil(((s.retryAt??this.now()+60000)-this.now())/1000)));
 }
 async failBoot(){
  const n=this.state.attempts;
  await this.patch(n>=LIMIT?{mode:'hold',retryAt:null}:{mode:'backoff',retryAt:this.now()+BACKOFF[Math.max(0,n-1)]});
  await this.arm();
 }
 admit(startNeeded){return this.serial(async()=>{
  const s=this.state;
  if(s.mode==='hold'||(s.mode==='backoff'&&s.retryAt>this.now()))throw this.error();
  // Ordinary already-running requests do not incur two storage writes each.
  // Their readiness check cannot start a container; failure is recorded below.
  if(!startNeeded&&s.mode==='ready')return false;
  // Reserve every potential wake durably before starting.
  await this.patch({mode:'booting',attempts:Math.min(LIMIT,s.attempts+1),retryAt:null});
  return Boolean(startNeeded);
 });}
 bootReady(){return this.serial(async()=>{
  if(this.state.mode!=='ready'||this.state.attempts!==0||this.state.retryAt!==null)await this.patch({mode:'ready',attempts:0,retryAt:null,terminalStatus:null});
 });}
 bootFailed(status=null){return this.serial(async()=>{if(this.state.mode!=='booting')await this.patch({attempts:Math.min(LIMIT,this.state.attempts+1)});if(terminalStartupStatus(status)){await this.patch({mode:'hold',retryAt:null,terminalStatus:status});await this.arm();throw this.error();}await this.failBoot();throw this.error();});}
 schedule(when){return this.serial(async()=>{
  if(!validTime(when))throw Error('INVALID_WORK_DEADLINE');
  await this.patch({pendingAt:Math.min(this.state.pendingAt??when,when),generation:this.state.generation+1});
  await this.arm();
 });}
 // An explicit existing authorized operator kick is the only reset of a hold.
 // Preserve any earlier pending deadline; no direct container start occurs.
 kick(){return this.serial(async()=>{
  const when=this.now()+1000;
  await this.patch({mode:'ready',attempts:0,recoveryFailures:0,retryAt:null,terminalStatus:null,pendingAt:Math.min(this.state.pendingAt??when,when),generation:this.state.generation+1});
  await this.arm();
 });}
 beginAlarm(){return this.serial(async()=>{
  if(this.state.pendingAt===null){
   // An existing pre-upgrade Cloudflare alarm can be delivered after its
   // native alarm value was consumed; this is an actual scheduled event.
   if(this.state.generation===0)await this.patch({pendingAt:this.now(),generation:1});
   else return null;
  }
  const s=this.state;
  if(s.mode==='hold'||(s.mode==='backoff'&&s.retryAt>this.now())||s.pendingAt>this.now()){await this.arm();return null;}
  const ticket={generation:s.generation+1,pendingAt:s.pendingAt};
  await this.patch({generation:ticket.generation,inFlightGeneration:ticket.generation,inFlightAt:s.pendingAt,pendingAt:null});
  return ticket;
 });}
 finishAlarm(ticket,nextAt){return this.serial(async()=>{
  if(nextAt!==null&&!validTime(nextAt))throw Error('INVALID_RECOVERY_DEADLINE');
  if(this.state.inFlightGeneration!==ticket.generation||this.state.inFlightAt!==ticket.pendingAt)throw Error('STALE_RECOVERY_CLAIM');
  const pending=nextAt===null?this.state.pendingAt:Math.min(this.state.pendingAt??nextAt,nextAt);
  await this.patch({pendingAt:pending,inFlightAt:null,inFlightGeneration:null,recoveryFailures:0});
  await this.arm();
 });}
 failAlarm(){return this.serial(async()=>{
  // A boot failure already persisted its own bounded policy.
  if(this.state.inFlightAt!==null)await this.patch({pendingAt:Math.min(this.state.pendingAt??this.state.inFlightAt,this.state.inFlightAt),inFlightAt:null,inFlightGeneration:null});
  if(this.state.mode==='hold'||this.state.mode==='backoff'){await this.arm();return;}
  const n=Math.min(LIMIT,this.state.recoveryFailures+1);
  await this.patch(n>=LIMIT?{recoveryFailures:n,mode:'hold',retryAt:null}:{recoveryFailures:n,mode:'backoff',retryAt:this.now()+BACKOFF[n-1]});
  await this.arm();
 });}
}
