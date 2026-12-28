// Provider-owned API contracts; these are Foundry starters, not official partner listings.
import {validatedTarget} from './security.mjs';
import {resourceFields,resourceActions} from './provider-actions.mjs';
const param=(name,location='path',required=true)=>({name,in:location,type:'string',required});
const get=(name,description,url,params=[])=>({name,description,method:'GET',url,params});
const records=[
 {id:'cloudflare',name:'Cloudflare',category:'Infrastructure',origin:'https://api.cloudflare.com',auth:'bearer',credential:'Scoped Cloudflare API token (Zone Read, Workers Scripts Read for selected operations).',docs:'https://developers.cloudflare.com/api/resources/zones/methods/list/',mcp:'https://mcp.cloudflare.com/mcp',tools:[
  get('list_zones','List authorized DNS zones, first page.','https://api.cloudflare.com/client/v4/zones?per_page=10'),
  get('list_worker_scripts','List Workers scripts for an authorized account.','https://api.cloudflare.com/client/v4/accounts/{account_id}/workers/scripts',[param('account_id')])
 ]},
 {id:'resend',name:'Resend',category:'Communication',origin:'https://api.resend.com',auth:'bearer',credential:'Resend API key with permission for domain reads, transactional sending and sent-email retrieval; sending-only keys may not suffice.',docs:'https://resend.com/docs/api-reference/domains/list-domains',mcp:'https://mcp.resend.com/mcp',tools:[
  get('list_domains','List authorized sending domains and verification status.','https://api.resend.com/domains?limit=10'),
  get('get_domain','Read one authorized sending domain.','https://api.resend.com/domains/{domain_id}',[param('domain_id')]),
  get('get_sent_email','Read a sent email and its latest delivery event.','https://api.resend.com/emails/{email_id}',[param('email_id')]),
  {name:'send_transactional_email',description:'Send one authorized transactional message from a verified sender to one recipient. Returns a provider email ID and independent readback, not guaranteed delivery.',method:'POST',url:'https://api.resend.com/emails',params:['from','to','subject','text'].map(name=>({name,in:'body',type:'string',required:true})),write_policy:{side_effect:'external_write',idempotency:'required',readback_url:'https://api.resend.com/emails',readback_pointer:'/subject',expected_arg:'subject',readback_mode:'resend_email'}}
 ]},
 {id:'meta_ads',name:'Meta Ads',category:'Marketing',origin:'https://graph.facebook.com',auth:'bearer',credential:'Customer-owned Meta user access token with ads_read and access to the selected ad accounts. Provider app permissions still apply.',docs:'https://developers.facebook.com/docs/marketing-api/reference/ad-account/',mcp:'https://mcp.facebook.com/ads',tools:[
  get('list_ad_accounts','List ad accounts available to the authorized user.','https://graph.facebook.com/v26.0/me/adaccounts?fields=id,name,account_status,currency&limit=10'),
  get('list_campaigns','Read campaigns for an authorized ad account; use numeric account ID without act_ prefix.','https://graph.facebook.com/v26.0/act_{account_id}/campaigns?fields=id,name,status,objective&limit=10',[param('account_id')]),
  get('read_ad_insights','Read account-level aggregate ad metrics for the last seven days.','https://graph.facebook.com/v26.0/act_{account_id}/insights?fields=spend,impressions,clicks&date_preset=last_7d',[param('account_id')])
 ]},
 {id:'hugging_face',name:'Hugging Face',category:'Intelligence',origin:'https://huggingface.co',auth:'none',credential:'No credential required for public Hub searches. Private repositories and inference are separate capabilities.',docs:'https://huggingface.co/docs/hub/api',mcp:'https://huggingface.co/mcp',tools:[
  get('search_models','Search public Hugging Face models; maximum ten results.','https://huggingface.co/api/models?limit=10',[param('search','query')]),
  get('search_datasets','Search public Hugging Face datasets; maximum ten results.','https://huggingface.co/api/datasets?limit=10',[param('search','query')]),
  get('search_spaces','Search public Hugging Face Spaces; maximum ten results.','https://huggingface.co/api/spaces?limit=10',[param('search','query')])
 ]},
 {id:'n8n',name:'n8n',category:'Automation',origin:null,auth:'n8n-api-key',credential:'API key from your own public HTTPS n8n instance, with workflow:list permission where supported. Public API availability depends on your installation and plan.',docs:'https://docs.n8n.io/api/authentication/',mcp:null,tools:[
  get('list_workflows','List workflows visible to the authorized n8n API key, first page.','/api/v1/workflows?limit=10')
 ]}
];
export const providerStarters=Object.freeze(records);
export function providerCatalog(){
 return providerStarters.map(({id,name,category,origin,auth,credential,docs,mcp,tools})=>({id,name,category,origin,auth,credential,docs,mcp,resource_fields:resourceFields[id]||[],optional_resource_actions:!!resourceFields[id],tool_count:tools.length,read_count:tools.filter(t=>t.method==='GET').length,write_count:tools.filter(t=>t.method!=='GET').length,tools:tools.map(t=>({name:t.name,description:t.description,method:t.method})),mode:tools.some(t=>t.method!=='GET')?'authorized-actions':'read-only',status:'starter',live_verified:false}));
}
export function resolveProviderStarter(id,origin,resources){
 const p=providerStarters.find(x=>x.id===id);
 if(!p)throw Error('PROVIDER_STARTER_NOT_FOUND');
 let base=p.origin;
 if(p.id==='n8n'){
  if(typeof origin!=='string'||origin.length>250)throw Error('PROVIDER_ORIGIN_REQUIRED');
  const supplied=new URL(origin);if(supplied.hash)throw Error('PROVIDER_ORIGIN_ONLY');
  const u=validatedTarget(origin);
  if(u.pathname!=='/'||u.search||u.hash||u.username||u.password)throw Error('PROVIDER_ORIGIN_ONLY');
  base=u.origin;
 }else if(origin!==undefined&&origin!==null&&origin!==''&&origin!==base)throw Error('PROVIDER_ORIGIN_MISMATCH');
 const tools=[...p.tools,...resourceActions(id,base,resources)].map(t=>{
  const url=t.url.startsWith('/')?base+t.url:t.url;
  const u=validatedTarget(url);
  if(u.origin!==base)throw Error('PROVIDER_ORIGIN_MISMATCH');
  return {...t,url,params:t.params.map(x=>({...x}))};
 });
 return {...p,origin:base,hostname:new URL(base).hostname.toLowerCase(),tools};
}

// Commissioning metadata is separate from installable generic starters.
export {commerceProviderCatalog} from './commerce-catalog.mjs';
