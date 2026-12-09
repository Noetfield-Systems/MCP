import {validatedTarget} from './security.mjs';

const name=/^[A-Za-z_][\w-]{0,63}$/;
const segment=/^[A-Za-z0-9_~-][A-Za-z0-9_.~-]{0,127}$/;
export function resourcePath(raw){
 const u=validatedTarget(raw);
 if(u.search||String(raw).includes('#'))throw Error('INVALID_WRITE_RESOURCE_PATH');
 const vars=[];
 for(const part of u.pathname.split('/')){
  const m=/^%7b([^%]+)%7d$/i.exec(part);
  if(m){if(!name.test(m[1])||vars.includes(m[1]))throw Error('INVALID_WRITE_RESOURCE_PATH');vars.push(m[1]);}
  else if(/%7b|%7d/i.test(part))throw Error('INVALID_WRITE_RESOURCE_PATH');
 }
 return {url:u,vars};
}
export function resolveResourcePath(raw,args){
 const {url,vars}=resourcePath(raw);
 url.pathname=url.pathname.split('/').map(part=>{
  const m=/^%7b([^%]+)%7d$/i.exec(part);if(!m)return part;
  const v=args[m[1]];
  if((typeof v!=='string'&&!(typeof v==='number'&&Number.isSafeInteger(v)))||!segment.test(String(v))||['.','..'].includes(String(v)))throw Error('INVALID_WRITE_RESOURCE_ID');
  return encodeURIComponent(String(v));
 }).join('/');
 if(vars.length&&/%7b|%7d/i.test(url.pathname))throw Error('INVALID_WRITE_RESOURCE_PATH');
 return url.href;
}
