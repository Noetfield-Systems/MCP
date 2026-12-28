// Bounded, private startup failure status on the existing process port only.
// Does not start normal Express routes, access data, retry or create a new resource.
import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {classifyFoundryDatabaseStartup} from './foundry-recovery-evidence.mjs';
export const STARTUP_SIGNAL_PROTOCOL='foundry-private-startup-v1';
export function terminalStartupStatus(status){return status==='DATABASE_QUOTA_BLOCKED'||status==='DATABASE_AUTH_BLOCKED'}
export async function createBoundedStartupFailureServer({error,edgeKey,port,host='0.0.0.0',timeoutMs=15000}){
 const state=classifyFoundryDatabaseStartup(error);
 // Only terminal dependency failures warrant a private status signal; otherwise
 // normal bounded generic edge recovery continues. Never open a public health route.
 if(!terminalStartupStatus(state.status)||typeof edgeKey!=='string'||edgeKey.length<40||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)return null;
 const expected=Buffer.from(edgeKey);
 let completed=false,timer,resolveDone;
 const done=new Promise(r=>{resolveDone=r;});
 let server;
 const finish=()=>{if(completed)return;completed=true;clearTimeout(timer);server.close(()=>resolveDone(state.status));server.closeAllConnections?.();};
 server=createServer((req,res)=>{
  const supplied=Buffer.from(typeof req.headers['x-foundry-edge-key']==='string'?req.headers['x-foundry-edge-key']:'');
  if(req.method!=='GET'||req.url!=='/healthz'||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){
   res.writeHead(404,{'Cache-Control':'no-store','Connection':'close'});res.end();return;
  }
  const body=JSON.stringify({schema:STARTUP_SIGNAL_PROTOCOL,...state});
  res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close','X-Foundry-Startup-Protocol':STARTUP_SIGNAL_PROTOCOL,'X-Foundry-Startup-Status':state.status});
  res.end(body,finish);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve)});
 timer=setTimeout(finish,timeoutMs);
 return {server,done};
}
