// Field definitions mirror the existing public Agent operation contracts.
// Server entitlement/operation checks remain authoritative.
const field=(key,label,type='text',required=true,options)=>({key,label,type,required,...(options?{options}:{})});
const domain=()=>field('domain','Company domain');
const pages=()=>field('max_pages','Maximum pages (1–5)','number',false);
const offers=()=>field('offerCatalog','Offer catalog (JSON array)','json');
const evidence=()=>field('evidence','Evidence (JSON array)','json',false);
const counter=()=>field('counterevidence','Counterevidence (JSON array)','json',false);
export const operationForms={
 company_intelligence_scanner:{label:'Company intelligence scanner',fields:[domain(),pages()]},
 hiring_intelligence:{label:'Workforce intelligence',fields:[field('provider','ATS provider','select',true,['greenhouse','lever','ashby']),field('board','Public board identifier'),field('region','Region','select',false,['global','eu']),field('previous','Previous snapshot (JSON)','json',false)]},
 resolve_business_identity:{label:'Resolve company identity',fields:[field('query','Legal company name'),field('limit','Result limit','number',false)]},
 understand_company:{label:'Understand company',fields:[domain(),pages()]},
 research_company:{label:'Research company and economic evidence',fields:[domain(),pages(),field('semantic','Include semantic interpretation','boolean',false)]},
 discover_stuck_signals:{label:'Discover reported operational problems',fields:[]},
 discover_demand:{label:'Independent economic discovery',fields:[]},
 discover_economic_signals:{label:'Find economic signals',fields:[field('limit','Result limit','number',false)]},
 discover_companies:{label:'Search company registries',fields:[field('query','Company name'),field('limit','Result limit','number',false)]},
 discover_opportunities:{label:'Research opportunities',fields:[field('objective','Research objective','textarea',false),field('domain','Company domain','text',false)]},
 discover_repository_signals:{label:'Research public repository signals',fields:[field('repository','Repository (owner/name)'),field('limit','Result limit','number',false)]},
 assess_opportunity:{label:'Assess opportunity',fields:[field('company','Company'),field('workflow','Affected workflow'),evidence(),counter(),field('impact','Impact hypothesis','number',false),field('fit','Fit hypothesis','number',false),field('urgency','Urgency hypothesis','number',false)]},
 rank_opportunities:{label:'Rank opportunities',fields:[field('opportunities','Opportunities and factors (JSON array)','json')]},
 recommend_from_signal:{label:'Recommend from source evidence',fields:[field('signal_id','Source signal identifier'),offers()]},
 recommend_offer:{label:'Recommend a relevant offer',fields:[field('company','Company'),field('workflow','Affected workflow'),offers(),evidence(),counter()]},
 prepare_proposal:{label:'Prepare a proposal',fields:[field('recommendation','Recommendation (JSON object)','json'),field('sender','Sender name'),field('postal_address','Business postal address'),field('contact_channel','Reply channel')]},
 prepare_inquiry_reply:{label:'Prepare an inquiry reply',fields:[field('inquiry','Buyer inquiry (JSON object)','json'),field('offer','Offer (JSON object)','json'),field('sender','Sender name')]},
 classify_reply:{label:'Classify buyer reply',fields:[field('message','Buyer message','textarea')]}
};
export function buildOperationArguments(operation,values){
 const form=Object.hasOwn(operationForms,operation)&&operationForms[operation];
 if(!form)throw Error('Unsupported operation');
 const result={};
 for(const f of form.fields){
  const raw=values[f.key];
  if(f.type==='boolean'){result[f.key]=raw===true;continue}
  if(raw===undefined||raw===null||String(raw).trim()===''){if(f.required)throw Error(f.label+' is required');continue}
  const value=String(raw).trim();
  if(f.type==='number'){const n=Number(value);if(!Number.isFinite(n))throw Error(f.label+' must be numeric');result[f.key]=n}
  else if(f.type==='json'){try{result[f.key]=JSON.parse(value)}catch{throw Error(f.label+' must be valid JSON')}}
  else if(f.type==='select'){if(!f.options.includes(value))throw Error('Invalid '+f.label);result[f.key]=value}
  else result[f.key]=value;
 }
 return result;
}
