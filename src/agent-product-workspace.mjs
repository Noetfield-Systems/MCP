// Account-scoped Agent workspace, using the existing Foundry database and public product operations.
export const AGENT_OPERATIONS=Object.freeze({lead:Object.freeze(['understand_company','research_company','discover_demand','discover_economic_signals','discover_companies','discover_opportunities','discover_repository_signals','assess_opportunity','rank_opportunities']),sales:Object.freeze(['recommend_from_signal','recommend_offer','prepare_proposal','prepare_inquiry_reply','classify_reply'])});
const origins={lead:'https://lead-agent.noetfield.com',sales:'https://sales-agent.noetfield.com'};
export function allowedAgentOperation(entitlements,product,operation){
 return Object.hasOwn(AGENT_OPERATIONS,product)&&!!entitlements?.[product]&&AGENT_OPERATIONS[product].includes(operation);
}
export async function runAgentOperation({product,operation,args,fetcher=fetch}){
 if(!Object.hasOwn(AGENT_OPERATIONS,product)||!AGENT_OPERATIONS[product].includes(operation)||!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16000)throw Error('INVALID_AGENT_REQUEST');
 // This invokes public research/draft endpoints, not external send or payment.
 const r=await fetcher(origins[product]+'/api/run',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({tool:operation,arguments:args}),signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('AGENT_UPSTREAM_'+r.status);
 const data=await r.json();if(!data||typeof data!=='object'||Array.isArray(data)||data.ok===false||data.error||data.isError===true||JSON.stringify(data).length>500000)throw Error('INVALID_AGENT_RESPONSE');return data;
}
