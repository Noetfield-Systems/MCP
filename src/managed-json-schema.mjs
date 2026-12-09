import * as z from 'zod/v4';

// Bounded JSON-schema subset for managed writes. Never silently discard a
// validation constraint or fetch a remote reference. Existing primitive params
// retain their previous representation.
const kinds=new Set(['string','integer','number','boolean','object','array']);
const nameOk=k=>typeof k==='string'&&/^[A-Za-z_][\w-]{0,63}$/.test(k)&&!['__proto__','constructor','prototype','request_id'].includes(k);
const annotations=new Set(['title','description','examples','example','$comment']);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const invalid=()=>{throw Error('UNSUPPORTED_MANAGED_JSON_SCHEMA')};
export function localReference(doc,ref){
 if(typeof ref!=='string'||!ref.startsWith('#/')||ref.length>300)invalid();
 const parts=ref.slice(2).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~'));
 let value=doc;
 for(const key of parts){if(['__proto__','prototype','constructor'].includes(key)||!plain(value)||!Object.hasOwn(value,key))invalid();value=value[key]}
 if(!plain(value))invalid();return value;
}
export function resolveLocalObject(raw,doc,seen=new Set()){
 if(!plain(raw))invalid();
 if(!Object.hasOwn(raw,'$ref'))return raw;
 if(Object.keys(raw).some(k=>k!=='$ref'&&!annotations.has(k))||seen.has(raw.$ref)||seen.size>=8)invalid();
 return resolveLocalObject(localReference(doc,raw.$ref),doc,new Set([...seen,raw.$ref]));
}
export function normalizeJsonSchema(raw,doc={},depth=0,budget={nodes:0},refs=new Set()){
 if(depth>6||++budget.nodes>128||!plain(raw))invalid();
 if(Object.hasOwn(raw,'$ref')){
  if(Object.keys(raw).some(k=>k!=='$ref'&&!annotations.has(k))||refs.has(raw.$ref)||refs.size>=8)invalid();
  return normalizeJsonSchema(localReference(doc,raw.$ref),doc,depth+1,budget,new Set([...refs,raw.$ref]));
 }
 const type=raw.type;if(!kinds.has(type))invalid();
 const allowed=new Set(['type',...annotations,...(type==='object'?['properties','required','additionalProperties']:type==='array'?['items','minItems','maxItems']:type==='string'?['minLength','maxLength']:type==='number'||type==='integer'?['minimum','maximum']:[])]);
 if(Object.keys(raw).some(k=>!allowed.has(k)))invalid();
 const out={type};
 const bounds=(lo,hi,cap,integer)=>{
  for(const key of [lo,hi])if(raw[key]!==undefined){
   const n=raw[key];if(typeof n!=='number'||!Number.isFinite(n)||(integer&&(!Number.isInteger(n)||n<0||n>cap)))invalid();out[key]=n;
  }
  if(out[lo]!==undefined&&out[hi]!==undefined&&out[lo]>out[hi])invalid();
 };
 if(type==='object'){
  if(!plain(raw.properties)||Object.keys(raw.properties).length>18||(raw.additionalProperties!==undefined&&raw.additionalProperties!==false))invalid();
  const required=raw.required??[];if(!Array.isArray(required)||new Set(required).size!==required.length||required.some(k=>!Object.hasOwn(raw.properties,k)))invalid();
  out.properties=Object.create(null);out.required=required;out.additionalProperties=false;
  for(const [k,v] of Object.entries(raw.properties)){if(!nameOk(k))invalid();out.properties[k]=normalizeJsonSchema(v,doc,depth+1,budget,refs)}
 }else if(type==='array'){
  bounds('minItems','maxItems',100,true);out.maxItems=out.maxItems??100;out.items=normalizeJsonSchema(raw.items,doc,depth+1,budget,refs);
 }else if(type==='string'){bounds('minLength','maxLength',500,true);out.maxLength=out.maxLength??500}
 else if(type==='number'||type==='integer'){bounds('minimum','maximum',0,false)}
 return out;
}
function zFor(s){
 if(s.type==='object')return z.strictObject(Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,s.required.includes(k)?zFor(v):zFor(v).optional()])));
 if(s.type==='array'){let a=z.array(zFor(s.items)).max(s.maxItems);return s.minItems===undefined?a:a.min(s.minItems)}
 if(s.type==='string'){let a=z.string().max(s.maxLength);return s.minLength===undefined?a:a.min(s.minLength)}
 if(s.type==='boolean')return z.boolean();
 let a=s.type==='integer'?z.number().int():z.number();if(s.minimum!==undefined)a=a.min(s.minimum);if(s.maximum!==undefined)a=a.max(s.maximum);return a;
}
export function managedParamSchema(p){
 if(!p||!nameOk(p.name)||!kinds.has(p.type)||typeof p.required!=='boolean')invalid();
 if(p.schema!==undefined){const s=normalizeJsonSchema(p.schema);if(s.type!==p.type)invalid();return zFor(s)}
 if(p.type==='object'||p.type==='array')invalid();
 return p.type==='integer'?z.number().int():p.type==='number'?z.number():p.type==='boolean'?z.boolean():z.string().max(500);
}
export function bodyParams(raw,doc){
 const s=normalizeJsonSchema(raw,doc);if(s.type!=='object')invalid();
 return Object.entries(s.properties).map(([name,v])=>{
  const primitiveLegacy=(v.type==='string'&&v.maxLength===500&&v.minLength===undefined)||(v.type==='boolean')||(['integer','number'].includes(v.type)&&v.minimum===undefined&&v.maximum===undefined);
  return {name,in:'body',type:v.type,required:s.required.includes(name),...(!primitiveLegacy?{schema:v}:{})};
 });
}
