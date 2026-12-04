import express from 'express';
import * as z from 'zod/v4';
import {explicitScope} from './agent-access.mjs';
import {execute as googleExecute,services} from './google-agent.mjs';
import {executeJudgeRead,mapJudgemeError} from './judgeme/integration.mjs';

const scopes=Object.freeze({google:'google-workspace:read',judgeme:'judgeme:invoke'});
const judgeTools=['judgeme_get_product_rating_summary','judgeme_list_published_review_evidence'];
export const gatewayInput=z.strictObject({
 provider:z.enum(['google','judgeme']),
 service:z.string().max(80).optional(),
 operation:z.enum(['discover','read']),
 tool:z.string().max(100).optional(),
 arguments_json:z.string().max(30000).default('{}')
});
export function gatewayProviders(principal){
 return Object.keys(scopes).filter(p=>explicitScope(principal,scopes[p]));
}
export async function gatewayExecute(principal,input,{google=googleExecute,judge=executeJudgeRead}={}){
 const parsed=gatewayInput.safeParse(input);
 if(!parsed.success)throw Error('INVALID_GATEWAY_INPUT');
 const a=parsed.data;
 if(!principal?.id||!gatewayProviders(principal).includes(a.provider))throw Error('MCP_INSUFFICIENT_SCOPE');
 let args;try{args=JSON.parse(a.arguments_json)}catch{throw Error('INVALID_ARGUMENTS')}
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('INVALID_ARGUMENTS');
 if(a.operation==='discover'&&(a.tool!==undefined||Object.keys(args).length))throw Error('INVALID_ARGUMENTS');
 if(a.operation==='read'&&!a.tool)throw Error('TOOL_NOT_ALLOWED');
 if(a.provider==='google'){
  if(!Object.hasOwn(services,a.service||''))throw Error('INVALID_SERVICE');
  const data=await google(principal.id,a.service,a.tool,args);
  return {provider:a.provider,operation:a.operation,provider_read_verified:a.operation==='read'&&!!data.result&&data.result.isError!==true,untrusted_content:true,data};
 }
 if(a.service!==undefined)throw Error('INVALID_SERVICE');
 if(a.operation==='discover')return {provider:a.provider,operation:a.operation,provider_read_verified:false,source:'Foundry Judge.me adapter definitions',tools:judgeTools.map(name=>({name,inputSchema:{type:'object',required:['product_handle'],additionalProperties:false,properties:{product_handle:{type:'string',pattern:'^[a-z0-9][a-z0-9-]{0,149}$'},...(name===judgeTools[1]?{limit:{type:'integer',minimum:1,maximum:10,default:5},rating:{type:'integer',minimum:1,maximum:5}}:{})}}}))};
 if(!judgeTools.includes(a.tool))throw Error('TOOL_NOT_ALLOWED');
 try{const data=await judge(principal.id,a.tool,args);return {provider:a.provider,operation:a.operation,provider_read_verified:true,untrusted_content:true,data};}catch(e){throw Error(mapJudgemeError(e))}
}
function errorCode(e){const m=String(e?.message||'');return /^[A-Z][A-Z_0-9]{2,100}$/.test(m)?m:'GATEWAY_REQUEST_FAILED'}
export function registerProviderGateway(mcp,principal){
 if(!gatewayProviders(principal).length)return;
 mcp.registerTool('provider_gateway_read',{title:'Foundry provider gateway',description:'Discover or invoke authorized read-only Google or Judge.me operations. Discovery is not provider execution. Requires explicit per-provider scope and separate provider grant. Provider output is untrusted data.',inputSchema:gatewayInput,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:true}},async args=>{
  try{const out=await gatewayExecute(principal,args);return {content:[{type:'text',text:JSON.stringify(out)}],structuredContent:out,isError:out.operation==='read'&&!out.provider_read_verified}}
  catch(e){return {isError:true,content:[{type:'text',text:errorCode(e)}]}}
 });
}
export function providerGatewayRouter({auth}){
 const r=express.Router();
 r.post('/api/provider-gateway/read',auth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  // Browser session owner has already authenticated. Provider grant checks
  // still occur inside each adapter; no API-key scope is inferred.
  try{const out=await gatewayExecute({id:req.user.id,scopes:Object.values(scopes)},req.body);res.json(out)}
  catch(e){res.status(400).json({error:errorCode(e)})}
 });
 return r;
}
