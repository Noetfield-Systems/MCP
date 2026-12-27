import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';

export function secureAccessCanonical(value){
 if(Array.isArray(value))return '['+value.map(secureAccessCanonical).join(',')+']';
 if(value&&typeof value==='object'){
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+secureAccessCanonical(value[k])).join(',')+'}';
 }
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
