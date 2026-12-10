import * as z from 'zod/v4';
import {safeGet} from './security.mjs';
const endpoint='https://noetfield-commercial-discovery.sina-kazemnezhad-ca.workers.dev/public/stuck-signals';
const ids=['stillswitch','rawnudge','wavscribe','202sh'];
const descriptions={
 discover_stuck_signals:'Retrieve up to four recent stored public licensing-transition research signals from the fixed curated feed. Discovery only: the feed is not an open-web search and does not establish residual pain or buyer intent. Use verify_residual_pain with one returned id to inspect its stored freshness, identity status and counterevidence.',
 verify_residual_pain:'Inspect stored source freshness, identity status and counterevidence for one exact id returned by discover_stuck_signals. This checks the saved evidence record only; it does not contact a buyer or confirm residual pain or buyer intent. Use recommend_commercial_action for a bounded research next step.',
 recommend_commercial_action:'Return the bounded research recommendation and potential scope for one curated signal id. This is an advisory next step only: it does not contact a buyer, perform outreach, place an order or collect payment. Use recommend_commercial_offer instead when matching an API requirement or supported commerce problem to a published Foundry offer.'
};
export async function invokeStuckSignal(name,args={},getter=safeGet){
 if(!Object.hasOwn(descriptions,name))throw Error('UNKNOWN_OPERATION');
 const url=new URL(endpoint);url.searchParams.set('operation',name);
 if(name!=='discover_stuck_signals'){
  if(!ids.includes(args.id))throw Error('UNKNOWN_SIGNAL');
  url.searchParams.set('id',args.id);
 }
 const result=await getter(url.href);
 const data=JSON.parse(result.body);
 if(data.schema!=='noetfield.stuck-signal-public.v1'||data.operation!==name||!Array.isArray(data.signals)||data.signals.length>4||data.signals.some(s=>!ids.includes(s.id)||s.verified_residual_pain!==false||s.buyer_intent!=='UNCONFIRMED'))throw Error('UPSTREAM_CONTRACT_MISMATCH');
 if(name!=='discover_stuck_signals'&&(data.signals.length!==1||data.signals[0].id!==args.id))throw Error('UPSTREAM_SIGNAL_MISMATCH');
 return data;
}
export function registerStuckSignalTools(mcp){
 for(const [name,description] of Object.entries(descriptions)){
  const titles={discover_stuck_signals:'Discover Curated Licensing Signals',verify_residual_pain:'Inspect Residual-Pain Evidence',recommend_commercial_action:'Recommend a Research Next Step'};
  mcp.registerTool(name,{title:titles[name],description,inputSchema:name==='discover_stuck_signals'?z.strictObject({}):z.strictObject({id:z.enum(ids).describe('Exact signal id returned by discover_stuck_signals; supported ids are stillswitch, rawnudge, wavscribe and 202sh.')}),annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:true}},async args=>{
   try{const data=await invokeStuckSignal(name,args);return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};}
   catch{return {isError:true,content:[{type:'text',text:'STUCK_SIGNAL_SOURCE_UNAVAILABLE_OR_INVALID'}]};}
  });
 }
}
