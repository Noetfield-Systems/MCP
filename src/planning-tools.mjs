import * as z from 'zod/v4';
import {planningTools} from './planning-portable.mjs';
const descriptions={
 planning_prepare:'Prepare a canonical, evidence-grounded planning request from caller-supplied objective, mode, audience, context, completed work and receipts. Use before a host model generates a candidate. Does not call a model, browse or inspect private sources.',
 planning_inspect_context:'Inspect only caller-supplied context for missing objectives, evidence, completed work, constraints and unknowns. Use before research or planning. Does not browse or infer missing facts.',
 planning_research:'Return specific research requests and evidence gaps for the caller to investigate through authorized tools. Use when current-state facts or sources are missing. Does not browse, retrieve sources or access private systems.',
 planning_compare_options:'Compare caller-supplied alternatives using stated trade-offs, cost basis and rationale. Use after evidence is collected. Does not invent scores, forecasts or market facts, and does not select on the caller’s behalf.',
 planning_create:'Create a canonical advisory candidate from supplied evidence, alternatives, measurable targets and tasks. Use after context inspection and research. A candidate is not authorization or completed execution. Does not execute or authorize tasks.',
 planning_critique:'Validate a supplied candidate for schema, evidence provenance, measurable targets, dependencies, urgency and unsupported completion claims. Use before compile. Structural review is not independent verification or runtime execution.',
 planning_revise:'Revise a supplied candidate while preserving completed work and its receipts; report attempts to change completed actions. Use after critique. Does not execute or authorize tasks.',
 planning_compile:'Compile structurally valid, ready actions into advisory proposals for the caller’s existing owner-controlled gateway. Use after critique and revision. Does not admit WorkPackets, grant authority or execute tasks.'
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
