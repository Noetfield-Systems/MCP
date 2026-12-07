// Shared UI/API catalogue, derived from the current public product contracts.
// No operation sends mail, changes a CRM deal or authorizes payment.
const f=(key,label,type='text',required=true,extra={})=>({key,label,type,required,...extra});
const domain=()=>f('domain','Company domain','text',true,{placeholder:'example.com'});
const pages=()=>f('max_pages','Public pages','number',false,{min:1,max:5,default:4});
const limit=(max=50,d=10)=>f('limit','Maximum results','number',false,{min:1,max,default:d});
const query=()=>f('query','Organization name');
const j=(key,label,type='object',required=true,placeholder='')=>f(key,label,type,required,{placeholder});
const choice=(key,label,options,required=true)=>f(key,label,'choice',required,{options});
const evidence=()=>j('evidence','Evidence (URL and claim)','array',false,'[{"url":"https://example.com/source","claim":"Observed fact"}]');
const counter=()=>j('counterevidence','Counterevidence','array',false,'[{"claim":"Existing alternative"}]');
const offers=()=>j('offerCatalog','Offer catalog · prices in minor units','array',true,'[{"name":"Integration","scope":"API integration","price_minor":29900,"currency":"USD"}]');
export const AGENT_CATALOG={
 lead:[
 ['understand_company','Understand a business','First-party company profile with sources.',[domain(),pages()]],
 ['research_company','Research company & evidence','Associate dated reports and optional model interpretations.',[domain(),pages(),f('semantic','Include model interpretation','boolean',false)]],
 ['company_intelligence_scanner','Company & workforce scanner','Inspect first-party career sources and advertised roles.',[domain(),pages()]],
 ['hiring_intelligence','Inspect a hiring board','Public vacancies, not actual hires or verified buyer intent.',[choice('provider','ATS provider',['greenhouse','lever','ashby']),f('board','Board identifier'),choice('region','Region',['global','eu'],false),j('previous','Previous snapshot','object',false)]],
 ['resolve_business_identity','Resolve business identity','Compare candidate registry identities.',[query(),limit()]],
 ['discover_companies','Discover registry companies','Find organizations in public registries.',[query(),limit()]],
 ['discover_demand','Independent demand discovery','Read source-supported problem observations, independently of an offer.',[]],
 ['discover_stuck_signals','Investigate workflow signals','Inspect existing public transition and pain observations.',[]],
 ['discover_economic_signals','Economic evidence & counterevidence','Retrieve dynamic public observations and contrary evidence.',[limit(50,30)]],
 ['discover_opportunities','Customer-directed discovery','Research opportunities against a business objective.',[f('objective','Business objective','textarea',false),f('domain','Business domain','text',false)]],
 ['discover_repository_signals','Repository signals','Inspect public issue evidence, not confirmed buyer intent.',[f('repository','Owner/repository','text',true,{placeholder:'n8n-io/n8n'}),limit(30,5)]],
 ['assess_opportunity','Assess economic opportunity','Evaluate evidence without inventing economic impact.',[f('company','Organization'),f('workflow','Workflow','textarea'),evidence(),counter(),...['impact','fit','urgency'].map(k=>f(k,k+' (if measured)','number',false,{min:0,max:100}))]],
 ['rank_opportunities','Rank opportunities','Compare candidate factors; unknowns remain unknown.',[j('opportunities','Candidate IDs and factors','array',true,'[{"id":"candidate-a","factors":{}}]')]]
 ],
 sales:[
 ['classify_reply','Classify buyer response','Identify opt-outs, questions and possible interest; context still required.',[f('message','Buyer message','textarea')]],
 ['recommend_from_signal','Recommend from evidence','Match your offers to a canonical public research signal.',[choice('signal_id','Public signal',['stillswitch','rawnudge','wavscribe','202sh','linkedoption-attribution-pain','erpnext-reconciliation-pain-report','subscription-renewal-loss-report']),offers()]],
 ['recommend_offer','Match a commercial offer','Compare scope with your own evidence.',[f('company','Organization'),f('workflow','Workflow','textarea'),offers(),evidence(),counter()]],
 ['prepare_proposal','Prepare a proposal','Generate an unsent draft from a saved or supplied recommendation.',[j('recommendation','Recommendation result'),f('sender','Business sender'),f('postal_address','Business postal address'),f('contact_channel','Business contact channel')]],
 ['prepare_inquiry_reply','Prepare inquiry response','Draft a response; opt-outs remain suppressed.',[j('inquiry','Inquiry reference and message','object',true,'{"reference":"inquiry-123","message":"Customer inquiry"}'),j('offer','Offer · price in minor units','object',true,'{"name":"Integration","scope":"API integration","price_minor":29900,"currency":"USD"}'),f('sender','Business sender')]],
 ['record_transition','Check deal transition','Validate a caller-recorded transition only; not a CRM mutation or payment.',[choice('stage','Current stage',['NEW','RESEARCHED','DRAFTED','SENT_RECORDED','REPLIED','MEETING_RECORDED','PROPOSAL_RECORDED','ACCEPTANCE_RECORDED','PAYMENT_RECORDED']),choice('event','Next stage',['RESEARCHED','DRAFTED','SENT_RECORDED','REPLIED','MEETING_RECORDED','PROPOSAL_RECORDED','ACCEPTANCE_RECORDED','PAYMENT_RECORDED','DELIVERY_RECORDED','CLOSED_LOST']),f('reference','Existing record reference')]]
 ]
};
export const AGENT_OPERATIONS=Object.freeze(Object.fromEntries(Object.entries(AGENT_CATALOG).map(([p,rows])=>[p,Object.freeze(rows.map(x=>x[0]))])));
export const operationDefinition=(p,n)=>Object.hasOwn(AGENT_CATALOG,p)?AGENT_CATALOG[p].find(x=>x[0]===n):undefined;
export function parseOperationFields(p,n,values){
 const def=operationDefinition(p,n);if(!def)throw Error('Unknown operation');const args={};
 for(const f of def[3]){const raw=values[f.key];if(f.type==='boolean'){if(raw===true)args[f.key]=true;continue}const v=String(raw??'').trim();
 if(!v){if(f.required)throw Error(f.label+' is required');continue}
 if(f.type==='number'){const x=Number(v);if(!Number.isFinite(x)||x<f.min||x>f.max||(!['impact','fit','urgency'].includes(f.key)&&!Number.isInteger(x)))throw Error(f.label+' must be between '+f.min+' and '+f.max);args[f.key]=x}
 else if(f.type==='array'||f.type==='object'){let x;try{x=JSON.parse(v)}catch{throw Error(f.label+' must be valid JSON')}if(f.type==='array'?!Array.isArray(x):(!x||typeof x!=='object'||Array.isArray(x)))throw Error(f.label+' must be a JSON '+f.type);args[f.key]=x}
 else if(f.type==='choice'){if(!f.options.includes(v))throw Error(f.label+' is invalid');args[f.key]=v}else args[f.key]=v;
 }if(JSON.stringify(args).length>16000)throw Error('Input exceeds operation size limit.');return args;
}
