// Shared browser/server allowlist: preserve only validated product destinations.
const studioPaths=new Set(['/studio','/studio/new','/studio/keys','/studio/billing']);
const workspaceViews=new Set(['overview','connections','servers','agents','activity','gateway','billing']);
const assetViews=new Set(['projects','knowledge','agents']);
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function productReturn(value,fallback='/#studio'){
 if(typeof value!=='string'||value.length>4096||!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return fallback;
 try{
  const u=new URL(value,'https://foundry.invalid');
  if(u.origin!=='https://foundry.invalid')return fallback;
  const path=u.pathname, hash=u.hash.slice(1), p=new URLSearchParams();
  if(studioPaths.has(path)){
   if(path==='/studio'){
    const server=u.searchParams.get('server'),starter=u.searchParams.get('starter');
    if(server&&uuid.test(server))p.set('server',server);
    if(starter&&/^[a-z0-9_]{1,80}$/.test(starter))p.set('starter',starter);
   }
   return path+(p.size?'?'+p:'');
  }
  if(path==='/chat'){
   for(const k of ['project','agent']){const v=u.searchParams.get(k);if(v&&uuid.test(v))p.set(k,v)}
   return path+(p.size?'?'+p:'');
  }
  if(path==='/workspace')return path+(workspaceViews.has(hash)?'#'+hash:'');
  if(path==='/workspace-assets')return path+(assetViews.has(hash)?'#'+hash:'');
  if(['/workflows','/judgeme.html','/google-workspace','/account.html'].includes(path))return path;
  if(['/oauth/authorize','/oauth/google-workspace/authorize'].includes(path))return path+u.search;
  if(path==='/'&&hash==='studio')return '/#studio';
  return fallback;
 }catch{return fallback}
}
