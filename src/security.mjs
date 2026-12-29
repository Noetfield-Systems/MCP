import {randomBytes, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import {createCommerceAdmission,isCommerceRequest} from './commerce-edge.mjs';
import {Agent, fetch as undiciFetch} from 'undici';

export const id=()=>crypto.randomUUID();
export const token=()=>randomBytes(32).toString('base64url');
export const sha=value=>createHash('sha256').update(value).digest('hex');
export function passwordHash(password){
  if(typeof password!=='string'||password.length<12||password.length>256) throw new Error('Password must have 12–256 characters');
  const salt=randomBytes(16).toString('hex');
  return salt+':'+scryptSync(password,salt,64).toString('hex');
}
export function passwordMatches(password,stored){
  try { const [salt,hash]=stored.split(':');const actual=scryptSync(password,salt,64);const expected=Buffer.from(hash,'hex');return actual.length===expected.length&&timingSafeEqual(actual,expected); } catch { return false; }
}
const blockedIp=(v)=>{
  if(net.isIP(v)!==4) return true;
  const p=v.split('.').map(Number);
  return p[0]===0||p[0]===10||p[0]===127||p[0]>=224||
   (p[0]===100&&p[1]>=64&&p[1]<=127)||
   (p[0]===169&&p[1]===254)||
   (p[0]===172&&p[1]>=16&&p[1]<=31)||
   (p[0]===192&&(p[1]===168||p[1]===0||p[1]===88||p[1]===2))||
   (p[0]===198&&(p[1]===18||p[1]===19||p[1]===51&&p[2]===100))||
   (p[0]===203&&p[1]===0&&p[2]===113);
};
export function validatedTarget(value){
  let u;try {u=new URL(value);}catch{throw new Error('Invalid HTTPS endpoint');}
  if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||!u.hostname||u.hostname.length>253||u.hostname==='localhost'||u.hostname.endsWith('.localhost')||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||net.isIP(u.hostname)||u.hostname.includes('[')||u.hostname.includes(']')) throw new Error('Only public-domain HTTPS endpoints on port 443 are supported');
  u.hash='';
  return u;
}
// Node's autoSelectFamily DNS contract requests an array when options.all=true.
// Pinning a single vetted public IPv4 must preserve both lookup callback forms.
export function pinnedPublicLookup(address){
  if(net.isIP(address)!==4||blockedIp(address)) throw new Error('Public IPv4 pin required');
  return (_hostname,options,cb)=>{
    if(options?.all) cb(null,[{address,family:4}]);
    else cb(null,address,4);
  };
}
export async function publicDispatcher(target,{connections=1}={}){
 if(![1,2].includes(connections))throw Error('INVALID_DISPATCHER_CONNECTIONS');
 const u=validatedTarget(target);
 const answers=await dns.lookup(u.hostname,{all:true,family:4,verbatim:true});
 if(!answers.length||answers.some(a=>blockedIp(a.address)))throw Error('Endpoint DNS is not a public IPv4 address');
 return new Agent({connect:{lookup:pinnedPublicLookup(answers[0].address)},connections,pipelining:0});
}
export function upstreamCredentialHeaders(authorization,authScheme='bearer',method='GET',target){
 if(!['bearer','n8n-api-key'].includes(authScheme)||(authScheme==='n8n-api-key'&&(!authorization||(method!=='GET'&&!(method==='POST'&&target instanceof URL&&!target.search&&/^\/api\/v1\/workflows\/[A-Za-z0-9_-]{1,100}\/(activate|deactivate)$/.test(target.pathname))))))throw Error('UNSUPPORTED_UPSTREAM_AUTH_SCHEME');
 if(!authorization)return {};
 if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9~+/_=.-]{10,6000}$/.test(authorization))throw Error('UPSTREAM_AUTH_HOST_OR_TOKEN_INVALID');
 return authScheme==='n8n-api-key'?{'X-N8N-API-KEY':authorization.slice(7)}:{Authorization:authorization};
}
export function redactUpstreamCredential(body,authorization){
 if(!authorization)return body;
 const value=authorization.slice(7);
 for(const secret of new Set([value,encodeURIComponent(value),JSON.stringify(value).slice(1,-1)]))body=body.split(secret).join('[REDACTED]');
 return body;
}
export async function safeGet(value,options={}){return safeRequest(value,{...options,method:'GET'});}
export async function safeRequest(value,{authorization,authorizedHost='api.github.com',method='GET',body,idempotencyKey,authScheme='bearer'}={}){
  if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))throw Error('UNSUPPORTED_UPSTREAM_METHOD');
  if(method!=='GET'&&(!authorization||! /^[a-f0-9]{64}$/.test(idempotencyKey||'')||!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>32768))throw Error('WRITE_AUTH_AND_SCHEMA_REQUIRED');
  const u=validatedTarget(value);
  const credentialHeaders=upstreamCredentialHeaders(authorization,authScheme,method,u);
  // Token injection is server-side only, host-pinned and never redirected.
  // OAuth defaults to api.github.com; BYOK must explicitly declare its exact fixed host.
  if(authorization&&(u.hostname.toLowerCase()!==authorizedHost||typeof authorization!=='string'||!/^Bearer [A-Za-z0-9~+/_=.-]{10,6000}$/.test(authorization)))throw Error('UPSTREAM_AUTH_HOST_OR_TOKEN_INVALID');
  const dispatcher=await publicDispatcher(u);
  try {
    const hasBody=method!=='GET'&&(method!=='DELETE'||Object.keys(body).length>0);
    const response=await undiciFetch(u,{method,redirect:'manual',headers:{Accept:'application/json, text/plain;q=0.9',...credentialHeaders,...(method==='GET'?{}:{'Idempotency-Key':idempotencyKey}),...(hasBody?{'Content-Type':'application/json'}:{})},...(hasBody?{body:JSON.stringify(body)}:{}),dispatcher,signal:AbortSignal.timeout(8000)});
    if(response.status>=300&&response.status<400) throw new Error('Upstream redirects are disabled');
    const header=Number(response.headers.get('content-length')||'0');
    if(header>262144) throw new Error('Upstream response exceeds 256 KiB');
    let total=0;const chunks=[];
    for await (const chunk of response.body??[]){total+=chunk.length;if(total>262144) throw new Error('Upstream response exceeds 256 KiB');chunks.push(chunk);}
    const data=Buffer.concat(chunks).toString('utf8');
    if(!response.ok) throw new Error('Upstream returned HTTP '+response.status);
    return {status:response.status,body:redactUpstreamCredential(data,authorization).slice(0,262144),contentType:response.headers.get('content-type')||'text/plain'};
  } catch(error) {
    // Preserve a bounded machine-readable error instead of an opaque fetch failure.
    // Never expose the original URL, query string, headers or connection secrets.
    if(error?.message==='fetch failed'){
      const reason=String(error.cause?.code||error.cause?.name||'NETWORK_ERROR').replace(/[^A-Z0-9_]/gi,'').slice(0,50);
      throw new Error('UPSTREAM_CONNECT_'+reason);
    }
    throw error;
  } finally {await dispatcher.close();}
}
export function toolUrl(record,args){
  const url=validatedTarget(record.url);
  for(const p of record.params||[]){
    const value=args?.[p.name];
    if(value===undefined||value===null||value===''){if(p.required) throw new Error('Missing '+p.name);continue;}
    if(p.in==='path'){
      const escaped=encodeURIComponent(String(value)); const target=encodeURIComponent('{'+p.name+'}');
      if(!url.pathname.includes(target)) throw new Error('Invalid path parameter '+p.name);
      url.pathname=url.pathname.replace(target,escaped);
    } else if(p.in==='query'){url.searchParams.set(p.name,String(value));}
  }
  if(/\{[^}]+\}/.test(url.pathname)) throw new Error('Unresolved path parameters');
  return url.toString();
}
export function specTools(doc,serverUrl){
  if(!doc||typeof doc!=='object'||!doc.paths||typeof doc.paths!=='object') throw new Error('OpenAPI paths object required');
  validatedTarget(serverUrl);
  const result=[];
  for(const [path,methods] of Object.entries(doc.paths)){
    if(!path.startsWith('/')||path.includes('..')||path.length>250) continue;
    const op=methods?.get;if(!op) continue;
    const raw=(op.operationId||('get_'+path.replace(/[^a-zA-Z0-9]+/g,'_'))).toLowerCase();
    const name=raw.replace(/[^a-z0-9_]/g,'_').slice(0,60);
    if(!name||result.some(t=>t.name===name)) continue;
    const params=[...(methods.parameters||[]),...(op.parameters||[])].filter(p=>p&&['path','query'].includes(p.in)&&/^[a-zA-Z_][\w-]{0,63}$/.test(p.name)).slice(0,18).map(p=>({name:p.name,in:p.in,required:p.in==='path'||!!p.required,type:['string','integer','number','boolean'].includes(p.schema?.type)?p.schema.type:'string'}));
    result.push({name,description:String(op.summary||op.description||'Read data from the upstream API').slice(0,280),method:'GET',url:new URL(path,serverUrl.replace(/\/$/,'')+'/').toString(),params});
    if(result.length>=30) break;
  }
  return result;
}
export function enforceOrigin(req,res,next){
 if(['GET','HEAD','OPTIONS'].includes(req.method)) return next();
 const origin=req.get('origin');
 if(origin){try{if(new URL(origin).host===req.get('host')&&new URL(origin).protocol===(req.secure?'https:':'http:')) return next();}catch{} return res.status(403).json({error:'ORIGIN_MISMATCH'});}
 return next(); // non-browser API clients authenticate with bearer tokens
}
// Called only for startup-enumerated files under the public root.
export function publicFileKind(file){
 if(/^\/(?:api|mcp|oauth|agent-kit|\.well-known)(?:\/|$)/i.test(file))return undefined;
 if(/\.html$/i.test(file))return 'page';
 if(/\.(?:css|js|mjs|json|ico|png|svg|webp|woff2?|jpg|jpeg|gif|avif|wasm)$/i.test(file))return 'asset';
 return undefined;
}
// Public file reads have independent budgets. Only real, startup-enumerated
// static files qualify; no user-chosen suffix or route prefix bypasses API limits.
export function throttle({now=Date.now,publicFiles=new Map()}={}){
 const slots=new Map(),commerceAdmission=createCommerceAdmission(now);
 return (req,res,next)=>{
  const read=req.method==='GET'||req.method==='HEAD';
  const classified=read?publicFiles.get(req.path):undefined;
  // Exact session introspection has its own finite per-IP budget. It cannot consume write/operation capacity.
  if(isCommerceRequest(req.method,req.path)){
   const decision=commerceAdmission(req.ip);
   if(decision.allowed)return next();
   res.setHeader('Retry-After',String(decision.retryAfter));
   return res.status(429).json({error:'RATE_LIMIT'});
  }
  const registration=req.method==='POST'&&req.path==='/api/auth/register';
  const kind=read&&req.path==='/api/me'?'identity':registration?'registration':classified==='asset'||classified==='page'?classified:'operation';
  const key=(req.ip||'unknown')+'|'+kind,time=now(),limit={asset:900,page:360,identity:120,registration:180,operation:180}[kind];
  const previous=slots.get(key);
  const state=!previous||previous.expires<=time?{n:0,expires:time+60000}:previous;
  state.n++;slots.set(key,state);
  if(slots.size>10000)for(const [k,v] of slots)if(v.expires<=time)slots.delete(k);
  if(state.n>limit){
   res.setHeader('Retry-After',String(Math.max(1,Math.ceil((state.expires-time)/1000))));
   return res.status(429).json({error:'RATE_LIMIT'});
  }
  next();
 };
}
