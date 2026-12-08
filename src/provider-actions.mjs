// Source-backed, explicitly resource-bound actions. No provider operation is
// executed during setup; the existing managed-write ledger owns dispatch.
export const resourceFields=Object.freeze({
 cloudflare:[{name:'account_id',label:'Cloudflare account ID'},{name:'worker_name',label:'Existing Worker script name'}],
 meta_ads:[{name:'campaign_id',label:'Existing campaign ID'}],
 n8n:[{name:'workflow_id',label:'Existing n8n workflow ID'}]
});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const cfPath=/^\/client\/v4\/accounts\/[a-f0-9]{32}\/workers\/scripts\/[A-Za-z0-9_-]{1,63}\/deployments$/i;
const metaPath=/^\/v26\.0\/[0-9]{5,30}$/;
const n8nPath=/^\/api\/v1\/workflows\/[A-Za-z0-9_-]{1,100}\/(activate|deactivate)$/;
const bodyString=name=>({name,in:'body',type:'string',required:true});
const policy=(mode,url,pointer,expectation)=>({side_effect:'external_write',idempotency:'required',readback_mode:mode,readback_url:url,readback_pointer:pointer,...expectation});
const post=(name,description,url,params,write_policy)=>({name,description,url,params,method:'POST',write_policy});
const read=(name,description,url)=>({name,description,url,params:[],method:'GET'});
export function resourceActions(id,base,resources){
 if(resources===undefined||resources===null||Object.keys(resources).length===0)return [];
 const fields=resourceFields[id];
 if(!fields||typeof resources!=='object'||Array.isArray(resources)||Object.keys(resources).length!==fields.length||fields.some(f=>!Object.hasOwn(resources,f.name)||typeof resources[f.name]!=='string'))throw Error('INVALID_PROVIDER_RESOURCES');
 if(id==='cloudflare'){
  if(!/^[a-f0-9]{32}$/i.test(resources.account_id)||!/^[A-Za-z0-9_-]{1,63}$/.test(resources.worker_name))throw Error('INVALID_CLOUDFLARE_RESOURCE');
  const url=base+'/client/v4/accounts/'+resources.account_id+'/workers/scripts/'+resources.worker_name+'/deployments';
  return [read('list_worker_deployments','Read deployments for the selected Worker.',url),post('deploy_worker_version','Deploy an existing version to 100% of traffic on the selected Worker. This changes live traffic.',url,[bodyString('version_id')],policy('cloudflare_deployment',url,'/result/versions/0/version_id',{expected_arg:'version_id'}))];
 }
 if(id==='meta_ads'){
  if(!/^[0-9]{5,30}$/.test(resources.campaign_id))throw Error('INVALID_META_RESOURCE');
  const url=base+'/v26.0/'+resources.campaign_id,lookup=url+'?fields=id,configured_status';
  return [read('get_campaign_status','Read configured status of the selected campaign.',lookup),post('set_campaign_status','Set selected campaign status to PAUSED or ACTIVE; ACTIVE may resume ad spend.',url,[bodyString('status')],policy('meta_campaign_status',lookup,'/configured_status',{expected_arg:'status'}))];
 }
 if(id==='n8n'){
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(resources.workflow_id))throw Error('INVALID_N8N_RESOURCE');
  const url=base+'/api/v1/workflows/'+resources.workflow_id;
  return [read('get_workflow','Read the selected n8n workflow and publication status.',url),...['activate','deactivate'].map(action=>post(action+'_workflow',(action==='activate'?'Publish':'Unpublish')+' the selected n8n workflow. This does not itself execute the workflow.',url+'/'+action,[],policy('n8n_workflow_state',url,'/active',{expected_value:action==='activate'})))];
 }
 throw Error('INVALID_PROVIDER_RESOURCES');
}
export function resourceWriteMode(tool,target,read){
 const p=tool.write_policy,params=tool.params,mode=p.readback_mode;
 const str=name=>params.length===1&&params[0].name===name&&params[0].type==='string'&&params[0].required===true;
 if(!['cloudflare_deployment','meta_campaign_status','n8n_workflow_state'].includes(mode))return false;
 const common=tool.method==='POST'&&p.side_effect==='external_write'&&target.origin===read.origin&&!target.search;
 let valid=false;
 if(mode==='cloudflare_deployment')valid=target.hostname==='api.cloudflare.com'&&cfPath.test(target.pathname)&&read.href===target.href&&str('version_id')&&p.expected_arg==='version_id'&&p.readback_pointer==='/result/versions/0/version_id';
 if(mode==='meta_campaign_status')valid=target.hostname==='graph.facebook.com'&&metaPath.test(target.pathname)&&read.pathname===target.pathname&&read.search==='?fields=id,configured_status'&&str('status')&&p.expected_arg==='status'&&p.readback_pointer==='/configured_status';
 if(mode==='n8n_workflow_state')valid=n8nPath.test(target.pathname)&&read.pathname===target.pathname.replace(/\/(activate|deactivate)$/,'')&&!read.search&&params.length===0&&p.readback_pointer==='/active'&&p.expected_value===target.pathname.endsWith('/activate');
 if(!common||!valid)throw Error('INVALID_RESOURCE_ACTION_POLICY');
 return true;
}
export function prepareResourceBody(mode,body){
 if(mode==='cloudflare_deployment'){
  if(typeof body.version_id!=='string'||!uuid.test(body.version_id))throw Error('INVALID_WORKER_VERSION_ID');
  return {strategy:'percentage',versions:[{version_id:body.version_id,percentage:100}]};
 }
 if(mode==='meta_campaign_status'&&!['PAUSED','ACTIVE'].includes(body.status))throw Error('INVALID_CAMPAIGN_STATUS');
 return body;
}
export function deploymentReadback(writeBody,target){
 const parsed=JSON.parse(writeBody),id=parsed?.result?.id;
 if(parsed.success!==true||typeof id!=='string'||!uuid.test(id))throw Error('INVALID_DEPLOYMENT_RECEIPT');
 return {id,url:target+'/'+id};
}
export function verifyDeploymentReadback(readBody,id,version){
 const got=JSON.parse(readBody),v=got?.result?.versions;
 if(got.success!==true||got.result?.id!==id||!Array.isArray(v)||v.length!==1||v[0].version_id!==version||v[0].percentage!==100)throw Error('READBACK_MISMATCH');
 return id;
}
