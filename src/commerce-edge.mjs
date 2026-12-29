import {commercialOffers} from './agent-commerce.mjs';
// Exact published discovery and recommendation share one per-IP budget.
// Ephemeral fixed-window state, like the existing Express throttle; no D1,
// KV, SQLite writes, timer, alarm or persistent resource.
export const isCommerceRead=(method,path)=>(method==='GET'||method==='HEAD')&&path==='/api/agent-commerce';
export const isCommerceRequest=(method,path)=>isCommerceRead(method,path)||(method==='POST'&&path==='/api/agent-commerce/recommend');
export function createCommerceAdmission(now=Date.now){
 const slots=new Map();
 return ip=>{
  const time=now(),key=ip||'unknown',previous=slots.get(key);
  const state=!previous||previous.expires<=time?{n:0,expires:time+60000}:previous;
  state.n++;slots.set(key,state);
  if(slots.size>10000)for(const [k,v] of slots)if(v.expires<=time)slots.delete(k);
  return {allowed:state.n<=180,retryAfter:Math.max(1,Math.ceil((state.expires-time)/1000))};
 };
}
const securityHeaders={
 'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'strict-origin-when-cross-origin',
 'X-Frame-Options':'DENY',
 'Content-Security-Policy':"default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
};
const catalog=JSON.stringify(commercialOffers());
export function commerceResponse(method,decision){
 const body=decision.allowed?catalog:JSON.stringify({error:'RATE_LIMIT'});
 return new Response(method==='HEAD'?null:body,{status:decision.allowed?200:429,headers:{...securityHeaders,'Content-Length':String(new TextEncoder().encode(body).byteLength),...(!decision.allowed?{'Retry-After':String(decision.retryAfter)}:{})}});
}
