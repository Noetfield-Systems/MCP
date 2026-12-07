// Pure validation and preparation of an already owner-authorized chat response.
export function preparePlanHandoff(conversation,index,allowedSources){
 if(!Number.isSafeInteger(index)||index<0||!Array.isArray(conversation?.messages))throw Error('PLAN_NOT_FOUND');
 const plan=conversation.messages[index];
 if(plan?.role!=='assistant'||plan.mode!=='plan'||typeof plan.content!=='string'||!plan.content.trim())throw Error('PLAN_NOT_FOUND');
 const selected=Array.isArray(plan.planning_sources)?plan.planning_sources:[plan.planning_sources];
 const source=selected.length===1&&allowedSources.includes(selected[0])?selected[0]:'';
 const truncated=plan.content.length>6000;
 return {goal:plan.content.slice(0,6000),source,truncated,provider:['managed','openai','deepseek','openrouter','huggingface'].includes(plan.provider)?plan.provider:'managed',model:typeof plan.model==='string'?plan.model.slice(0,200):'',requiresSourceSelection:!source};
}
