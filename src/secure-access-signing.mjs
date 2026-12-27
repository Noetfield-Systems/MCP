import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';

const unicode=value=>{
 if(!value.isWellFormed())throw Error('INVALID_CANONICAL_JSON');
 return JSON.stringify(value);
};

export function secureAccessCanonical(value,depth=0){
 if(depth>48)throw Error('INVALID_CANONICAL_JSON');
 if(typeof value==='string')return unicode(value);
 if(typeof value==='number'&&(!Number.isFinite(value)||(Number.isInteger(value)&&!Number.isSafeInteger(value))))throw Error('INVALID_CANONICAL_JSON');
 if(Array.isArray(value))return '['+value.map(item=>secureAccessCanonical(item,depth+1)).join(',')+']';
 if(value&&typeof value==='object'){
  return '{'+Object.keys(value).sort().map(k=>unicode(k)+':'+secureAccessCanonical(value[k],depth+1)).join(',')+'}';
 }
 if(value!==null&&!['boolean','number'].includes(typeof value))throw Error('INVALID_CANONICAL_JSON');
 return JSON.stringify(value);
}

export const digest=value=>createHash('sha256').update(secureAccessCanonical(value)).digest('hex');

export function secureAccessSigner(encoded=process.env.FOUNDRY_SECURE_ACCESS_SIGNING_KEY){
 if(!encoded)return null;
 try{
  const key=createPrivateKey({key:Buffer.from(encoded,'base64url'),type:'pkcs8',format:'der'});
  if(key.asymmetricKeyType!=='ed25519')return null;
  const publicKey=createPublicKey(key).export({type:'spki',format:'der'});
  const keyId=createHash('sha256').update(publicKey).digest('hex');
  return {
   public:{key_id:keyId,public_key:publicKey.toString('base64url')},
   envelope:receipt=>({receipt,key_id:keyId,signature:sign(null,Buffer.from(secureAccessCanonical(receipt)),key).toString('base64url')})
  };
 }catch{return null}
}

export function secureAccessVerificationKeys(raw=process.env.FOUNDRY_SECURE_ACCESS_RETIRED_PUBLIC_KEYS){
 if(!raw)return new Map();
 const keys=JSON.parse(raw);
 if(!Array.isArray(keys)||keys.length>20)throw Error('INVALID_RETIRED_SIGNING_KEYS');
 const entries=keys.map(value=>{
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{59}$/.test(value))throw Error('INVALID_RETIRED_SIGNING_KEYS');
  const der=Buffer.from(value,'base64url');
  const key=createPublicKey({key:der,type:'spki',format:'der'});
  if(key.asymmetricKeyType!=='ed25519'||!key.export({type:'spki',format:'der'}).equals(der)||der.toString('base64url')!==value)throw Error('INVALID_RETIRED_SIGNING_KEYS');
  const key_id=createHash('sha256').update(der).digest('hex');
  return [key_id,{key_id,public_key:value}];
 });
 return new Map(entries);
}
