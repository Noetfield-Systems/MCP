import {fetch as undiciFetch} from 'undici';
import {publicDispatcher,validatedTarget,redactUpstreamCredential} from './security.mjs';
import {validCommercePlan} from './commerce-connectors.mjs';
// Private read-only provider transport, reuses Foundry public DNS pinning.
export async function executeCommerceRead(plan){
 if(!validCommercePlan(plan))throw Error('COMMERCE_READ_DENIED');
 const u=validatedTarget(plan.url);
 let dispatcher;
 try{
  dispatcher=await publicDispatcher(u);
  const response=await undiciFetch(u,{method:plan.method,headers:{Accept:'application/json',...plan.headers},...(plan.body?{body:plan.body}:{}),redirect:'manual',dispatcher,signal:AbortSignal.timeout(8000)});
  if(response.status!==200||Number(response.headers.get('content-length')||0)>262144){await response.body?.cancel();throw Error('COMMERCE_READ_DENIED')}
  const parts=[];let total=0;
  for await(const chunk of response.body??[]){total+=chunk.length;if(total>262144)throw Error('COMMERCE_READ_DENIED');parts.push(chunk)}
  const secret=plan.headers.Authorization?.slice(7)||plan.headers['X-Shopify-Access-Token']||plan.headers['x-amz-access-token'];
  return JSON.parse(redactUpstreamCredential(Buffer.concat(parts).toString('utf8'),'Bearer '+secret));
 }catch{throw Error('COMMERCE_READ_DENIED')}finally{if(dispatcher)await dispatcher.close();}
}
