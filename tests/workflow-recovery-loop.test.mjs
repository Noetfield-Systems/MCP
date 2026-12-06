import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryLoop,recoveryDelay,ACTIVE_MS,IDLE_MS} from '../src/workflow-recovery-loop.mjs';
test('idle scheduler permits database suspension; active recovery and due schedules stay bounded',()=>{
 const now=1000000;
 assert.equal(recoveryDelay({},now),IDLE_MS);
 assert.equal(recoveryDelay({running:true},now),ACTIVE_MS);
 assert.equal(recoveryDelay({next_at:new Date(now+120000)},now),120000);
 assert.equal(recoveryDelay({next_at:new Date(now-1)},now),ACTIVE_MS);
 assert.equal(recoveryDelay({next_at:new Date(now+3600000)},now),IDLE_MS);
 assert.equal(recoveryDelay({next_at:'invalid'},now),ACTIVE_MS);
});
function fixture(recover,readPending){
 let timer,delay;
 const loop=createRecoveryLoop({recover,readPending,setTimer:(fn,ms)=>{timer=fn;delay=ms;return 1;},clearTimer:()=>{timer=null;}});
 return {loop,delay:()=>delay,fire:()=>{const fn=timer;timer=null;return fn();},hasTimer:()=>!!timer};
}
test('startup, idle, local mutation wake, active recovery, and stop',async()=>{
 let count=0,running=false;const f=fixture(async()=>{count++},async()=>({running}));
 f.loop.start();assert.equal(f.delay(),0);await f.fire();assert.equal(f.delay(),IDLE_MS);
 running=true;f.loop.wake();assert.equal(f.delay(),0);await f.fire();assert.equal(f.delay(),ACTIVE_MS);assert.equal(count,2);
 f.loop.stop();assert.equal(f.hasTimer(),false);f.loop.wake();assert.equal(f.hasTimer(),false);
});
test('mutation during in-flight scan cannot be lost; failures retry at active interval',async()=>{
 let release;const pending=new Promise(r=>{release=r;});const f=fixture(async()=>{},async()=>{await pending;return {}});
 f.loop.start();const tick=f.fire();f.loop.wake();release();await tick;assert.equal(f.delay(),ACTIVE_MS);
 const g=fixture(async()=>{throw Error('database temporarily unavailable')},async()=>({}));
 g.loop.start();await g.fire();assert.equal(g.delay(),ACTIVE_MS);
});
