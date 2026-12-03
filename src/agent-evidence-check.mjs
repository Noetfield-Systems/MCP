import * as z from 'zod/v4';

const FEATURES = ['tool_schema_discovery','happy_path','invalid_input_case','unauthorized_request_case','error_handling','deployment_instructions','client_setup_instructions'];
const URL = 'https://platform.noetfield.com/api/agent-integration-evidence-check';
export const evidenceInput = z.strictObject({observed:z.array(z.strictObject({
  id:z.enum(FEATURES),passed:z.boolean(),evidence_ref:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/).optional()
})).max(7)});
export async function callEvidenceCheck(input, transport=fetch){
  try{
    const args=evidenceInput.parse(input);
    if(new Set(args.observed.map(x=>x.id)).size!==args.observed.length)throw Error('DUPLICATE_OBSERVATIONS');
    const response=await transport(URL,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('UPSTREAM_UNAVAILABLE');
    const data=await response.json();
    if(data.operation!=='reference_feature_coverage'||data.execution!=='COMPLETED'||data.independent_verification!==false||!Number.isFinite(data.result?.coverage)||data.result.coverage<0||data.result.coverage>1||!Array.isArray(data.result?.missing)||!/^[a-f0-9]{64}$/.test(data.input_sha256||'')||data.offer_id!=='agent-ready-api'||data.offer_url!=='https://www.noetfield.com/engineering/?practice=agent-enablement&offer=agent-ready-api#project-enquiry')throw Error('INVALID_RECEIPT');
    return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};
  }catch(_){return {isError:true,content:[{type:'text',text:'Evidence check unavailable or invalid input. No completed assessment is claimed.'}]};}
}
