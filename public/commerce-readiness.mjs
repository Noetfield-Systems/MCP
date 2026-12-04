// Shared deterministic, bounded static assessment. No network, source execution, or secret extraction.
export const READINESS_VERSION='2026-12-04.1';
export const REFERENCES=Object.freeze({shopify:'https://shopify.dev/docs/apps/build/authentication-authorization/migrate-to-expiring-offline-access-tokens',gadget:'https://gadget.dev/blog/gadget-wind-down'});
export function assessCommerce({app_type='unknown',files=[]}={}){
 if(!['public','custom','unknown'].includes(app_type)||!Array.isArray(files)||files.length<1||files.length>16)throw Error('INVALID_ASSESSMENT_INPUT');
 let size=0;const findings=[],seen=new Set();
 function add(code,kind,file,line,detail,action){const key=code+'|'+file;if(seen.has(key))return;seen.add(key);findings.push({code,kind,file,line,detail,action})}
 for(const f of files){
  if(!f||typeof f.name!=='string'||f.name.length>180||!f.name.trim()||typeof f.text!=='string'||f.text.length>60000||(size+=f.text.length)>120000)throw Error('INPUT_LIMIT_EXCEEDED');
  const file=f.name.replace(/[\x00-\x1f\x7f]/g,'?');
  if(/(?:^|[/\\])\.env(?:\.|$)|\.(?:pem|key|p12|pfx)$/i.test(file))throw Error('SECRET_FILE_NOT_SUPPORTED');
  let pkg; if(/(?:^|[/\\])package\.json$/i.test(file)){try{pkg=JSON.parse(f.text)}catch{}}
  if(pkg&&typeof pkg==='object'){
   const names=Object.keys({...pkg.dependencies,...pkg.devDependencies,...pkg.peerDependencies});
   if(names.some(n=>/^@gadgetinc\//i.test(n)))add('GADGET_PACKAGE','dependency_evidence',file,null,'Manifest declares a Gadget package.','Inventory deployed models, jobs, API clients and data exports; verify runtime dependence.');
   if(names.some(n=>/^@shopify\//i.test(n)))add('SHOPIFY_PACKAGE','dependency_evidence',file,null,'Manifest declares a Shopify package.','Check the deployed version and official token lifecycle implementation.');
  }
  const lines=f.text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){const l=lines[i];if(/\bexpiring\s*[:=]\s*(?:false\b|0\b|["']0["'])|["']expiring["']\s*:\s*(?:false\b|0\b)/i.test(l))add('NON_EXPIRING_SETTING','review_required',file,i+1,'Source contains an explicit non-expiring setting candidate.','Confirm this is a deployed offline Shopify token acquisition path; inspect API logs and migrate if applicable.');
   if(/\bexpiring\s*[:=]\s*(?:true\b|1\b|["']1["'])|["']expiring["']\s*:\s*(?:true\b|1\b)/i.test(l))add('EXPIRING_SETTING','positive_signal',file,i+1,'Source contains an expiring-token setting candidate.','Verify existing installations, refresh rotation and expiry handling in deployed runtime.');
   if(/\brefresh_token\b|\brefreshToken\b/.test(l))add('REFRESH_REFERENCE','positive_signal',file,i+1,'Source references refresh-token terminology.','Verify secure persistence, rotation, concurrency and failure recovery; a reference is not implementation proof.');
   if(/\b(?:isOnline|is_online)\s*[:=]\s*false\b|\boffline_access_token\b/.test(l))add('OFFLINE_REFERENCE','review_required',file,i+1,'Source references offline token use.','Confirm actual token type in the provider dashboard and deployed requests.');
   if(/(?:https?:\/\/[^\s"'<>]*\.gadget\.app\b|from\s*["']@gadgetinc\/|require\(["']@gadgetinc\/)/i.test(l))add('GADGET_SOURCE_REFERENCE','dependency_evidence',file,i+1,'Source references a Gadget package or hosted endpoint.','Trace the actual deployed dependency and plan data export, replacement and cutover.');
  }
 }
 const shopifySignal=findings.some(x=>['SHOPIFY_PACKAGE','NON_EXPIRING_SETTING','EXPIRING_SETTING','REFRESH_REFERENCE','OFFLINE_REFERENCE'].includes(x.code));
 const gadgetSignal=findings.some(x=>x.code.startsWith('GADGET_'));
 return {schema:'foundry.commerce-readiness.v1',version:READINESS_VERSION,assessment:'static_triage_not_runtime_verification',files_examined:files.length,characters_examined:size,app_type,shopify:{applicability:app_type==='public'?'public_app_confirm_token_usage':app_type==='custom'?'custom_app_outside_this_public_app_requirement':'confirm_distribution_type',deadline:'2027-01-01',api_enforcement:'2027-04-01',source:REFERENCES.shopify,signal:shopifySignal,verification:'unknown'},gadget:{deadline:'2027-03-31',source:REFERENCES.gadget,signal:gadgetSignal,verification:'unknown'},findings,limitations:['Lexical triage only. Comments, examples, unrelated settings and unused dependencies can produce matches.','Missing matches do not establish safety or readiness.','No live provider, deployed code, credentials, migration or payment was verified.'],next_steps:['Inspect the actual deployed authentication and dependency paths.','Verify provider logs and test refresh, data export, cutover and rollback where applicable.']};
}
