import * as z from 'zod/v4';
import {planningTools} from './planning-portable.mjs';
const descriptions={
 planning_prepare:'Prepare evidence-grounded instructions for your host model; no model call.',
 planning_inspect_context:'Find gaps in caller-supplied planning context.',
 planning_research:'Return research requests; does not browse or retrieve sources.',
 planning_compare_options:'Compare provided alternatives, costs and tradeoffs.',
 planning_create:'Build an advisory candidate from your supplied plan; no execution.',
 planning_critique:'Detect malformed plans, target-priority confusion, cycles and unsupported completion.',
 planning_revise:'Preserve completed actions while revising a candidate.',
 planning_compile:'Return runnable advisory action candidates; no WorkPacket admission.'
};
function bounded(x,depth=0){if(depth>12)throw Error('depth');if(Array.isArray(x)){if(x.length>128)throw Error('array');x.forEach(v=>bounded(v,depth+1));}else if(x&&typeof x==='object'){const pairs=Object.entries(x);if(pairs.length>128)throw Error('keys');pairs.forEach(([k,v])=>{if(['__proto__','constructor','prototype'].includes(k))throw Error('key');bounded(v,depth+1)});}return x;}
export function registerPlanningTools(mcp){
 for(const [name,fn] of Object.entries(planningTools)){
  mcp.registerTool(name,{description:descriptions[name]+' Public tool: nonconfidential inputs only. Structural review is not independent evidence verification.',inputSchema:z.object({input_json:z.string().min(2).max(30000)}),annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},async({input_json})=>{
   try{const input=bounded(JSON.parse(input_json));if(!input||typeof input!=='object'||Array.isArray(input))throw Error('object required');const data=fn(input);return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};}
   catch{return {isError:true,content:[{type:'text',text:'Invalid or oversized planning input'}]};}
  });
 }
}
