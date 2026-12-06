// One scheduler for the existing single-replica runtime. No new worker or database.
export const ACTIVE_MS=10_000;
export const IDLE_MS=600_000;
export function recoveryDelay({running=false,next_at=null}={},now=Date.now()){
 if(running)return ACTIVE_MS;
 if(next_at===null)return IDLE_MS;
 const due=new Date(next_at).getTime();
 return Number.isFinite(due)?Math.max(ACTIVE_MS,Math.min(IDLE_MS,due-now)):ACTIVE_MS;
}
export function createRecoveryLoop({recover,readPending,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,onError=()=>{}}){
 let timer=null,busy=false,pending=false,stopped=false;
 function schedule(ms){if(stopped)return;if(timer!==null)clearTimer(timer);timer=setTimer(tick,ms);timer?.unref?.();}
 async function tick(){
  timer=null;if(stopped)return;if(busy){pending=true;return;}
  busy=true;let delay=ACTIVE_MS;
  try{await recover();delay=recoveryDelay(await readPending(),now());}catch(e){onError(e);}
  finally{busy=false;if(pending){pending=false;delay=Math.min(delay,ACTIVE_MS);}schedule(delay);}
 }
 return {start(){if(!stopped&&!busy&&timer===null)schedule(0);},wake(){if(stopped)return;if(busy){pending=true;return;}schedule(0);},stop(){stopped=true;if(timer!==null)clearTimer(timer);timer=null;}};
}
