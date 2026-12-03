// Read-only Ecwid catalog adapter. All returned text is untrusted catalog data.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
export const SCOPE='read_catalog';
export const id=value=>{
  if(!/^[1-9]\d{0,15}$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw Error('INVALID_ID');
  return String(value);
};
export function assertScope(scope){
  if(typeof scope!=='string'||scope.trim()!==SCOPE)throw Error('ECWID_SCOPE_MISMATCH');
  return SCOPE;
}
const key=raw=>{if(!/^[a-f0-9]{64}$/i.test(raw||''))throw Error('ECWID_KEY_NOT_CONFIGURED');return Buffer.from(raw,'hex');};
const aad=(owner,store)=>Buffer.from('ecwid:v1:'+owner+':'+id(store));
export function seal(token,owner,store,secret){
  if(typeof token!=='string'||!/^secret_[A-Za-z0-9~+/_=.-]{3,5900}$/.test(token))throw Error('ECWID_INVALID_TOKEN');
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(secret),iv);c.setAAD(aad(owner,store));
  const body=Buffer.concat([c.update(token,'utf8'),c.final()]);return [iv,c.getAuthTag(),body].map(v=>v.toString('base64url')).join('.');
}
export function unseal(value,owner,store,secret){
  const parts=String(value).split('.');if(parts.length!==3)throw Error('ECWID_INVALID_CIPHER');
  const [iv,tag,body]=parts.map(v=>Buffer.from(v,'base64url'));
  if(iv.length!==12||tag.length!==16||!body.length)throw Error('ECWID_INVALID_CIPHER');
  const d=createDecipheriv('aes-256-gcm',key(secret),iv);d.setAAD(aad(owner,store));d.setAuthTag(tag);
  return Buffer.concat([d.update(body),d.final()]).toString('utf8');
}
const text=(v,n=240)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,n):null;
const stock=v=>typeof v.inStock==='boolean'?v.inStock:typeof v.instock==='boolean'?v.instock:null;
const price=v=>typeof v.defaultDisplayedPrice==='number'&&Number.isFinite(v.defaultDisplayedPrice)?v.defaultDisplayedPrice:null;
export const fields='id,name,sku,enabled,inStock,unlimited,defaultDisplayedPrice,defaultDisplayedPriceFormatted';
export const variantFields='id,sku,inStock,unlimited,defaultDisplayedPrice,defaultDisplayedPriceFormatted,options(name,value)';
export function product(v){
  if(!v||v.enabled!==true)return null;
  return {product_id:id(v.id),name:text(v.name),sku:text(v.sku),in_stock:stock(v),unlimited:typeof v.unlimited==='boolean'?v.unlimited:null,displayed_price:price(v),formatted_price:text(v.defaultDisplayedPriceFormatted,60)};
}
export function variant(v){
  return {variant_id:id(v.id),sku:text(v.sku),in_stock:stock(v),unlimited:typeof v.unlimited==='boolean'?v.unlimited:null,displayed_price:price(v),formatted_price:text(v.defaultDisplayedPriceFormatted,60),options:Array.isArray(v.options)?v.options.slice(0,30).map(o=>({name:text(o.name),value:text(o.value)})):[]};
}
async function variants(get,pid){
  const rows=await get('/products/'+id(pid)+'/combinations',{responseFields:variantFields});
  if(!Array.isArray(rows)||rows.length>500)throw Error('ECWID_VARIANT_RESPONSE_INVALID');
  return rows.map(variant);
}
const evidence=()=>({source:'Ecwid REST API',retrieved_at:new Date().toISOString(),catalog_text_untrusted:true});
export async function searchProducts({query,match_by='name',limit=10,offset=0},get){
  if(typeof query!=='string'||!query.trim()||query.length>160||!['name','sku'].includes(match_by)||!Number.isInteger(limit)||limit<1||limit>20||!Number.isInteger(offset)||offset<0||offset>10000)throw Error('INVALID_SEARCH');
  query=query.trim();
  const data=await get('/products',{[match_by==='sku'?'sku':'keyword']:query,limit,offset,responseFields:'total,count,offset,items('+fields+')'});
  if(!Array.isArray(data?.items)||data.items.length>100)throw Error('ECWID_INVALID_RESPONSE');
  const items=[];
  for(const raw of data.items){
    const p=product(raw);if(!p)continue;
    if(match_by==='name'){if(p.name?.toLowerCase().includes(query.toLowerCase()))items.push(p);}
    else {
      const all=await variants(get,p.product_id);
      const matches=all.filter(v=>v.sku===query||(!v.sku&&p.sku===query));
      if(p.sku===query||matches.length)items.push({...p,matched_variants:matches,availability_note:matches.length?'Use matched variant stock, not base product stock.':'Base product match.'});
    }
  }
  return {...evidence(),items:items.slice(0,limit),upstream_total:Number.isSafeInteger(data.total)?data.total:null,offset,complete:Number.isSafeInteger(data.total)&&offset+data.items.length>=data.total&&items.length<=limit};
}
export async function getProduct({product_id,include_variants=true},get){
  const pid=id(product_id),raw=await get('/products/'+pid,{responseFields:fields});
  const p=product(raw);if(!p||p.product_id!==pid)throw Error('ECWID_PRODUCT_NOT_FOUND');
  return {...evidence(),product:p,...(include_variants?{variants:await variants(get,pid)}:{})};
}
export function tokenRequest(store,code,cfg){
  if(typeof code!=='string'||!code||code.length>1024)throw Error('INVALID_CODE');
  return {url:'https://my.ecwid.com/api/oauth/token/'+id(store),options:{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({client_id:cfg.clientId,client_secret:cfg.secret,code,redirect_uri:cfg.callback,grant_type:'authorization_code'}),signal:AbortSignal.timeout(9000)}};
}
export function validateTokenResponse(data,store){
  if(!data||id(data.store_id)!==id(store)||String(data.token_type).toLowerCase()!=='bearer'||typeof data.access_token!=='string'||!/^secret_[A-Za-z0-9~+/_=.-]{3,5900}$/.test(data.access_token))throw Error('ECWID_TOKEN_INVALID');
  assertScope(data.scope);return data.access_token;
}
