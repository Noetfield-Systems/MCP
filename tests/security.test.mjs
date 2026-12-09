import test from 'node:test';
import assert from 'node:assert/strict';
import {validatedTarget,toolUrl,specTools,passwordHash,passwordMatches,pinnedPublicLookup,throttle,safeRequest,publicFileKind} from '../src/security.mjs';

test('public HTTPS host required, internal and literal IP blocked',()=>{
  assert.equal(validatedTarget('https://api.example.com/v1').hostname,'api.example.com');
  for(const candidate of ['http://example.com','https://localhost/path','https://127.0.0.1','https://[::1]','https://api.example.com:8080/test','https://x.internal']) assert.throws(()=>validatedTarget(candidate));
});
test('tools cannot redirect through agent-provided arguments',()=>{
 const tool={url:'https://api.example.com/products/{id}',params:[{name:'id',in:'path',required:true,type:'string'},{name:'category',in:'query',required:false,type:'string'}]};
 const u=new URL(toolUrl(tool,{id:'a/b',category:'house & home'}));
 assert.equal(u.hostname,'api.example.com');
 assert.equal(u.searchParams.get('category'),'house & home');
 assert.ok(u.pathname.includes('a%2Fb'));
 assert.throws(()=>toolUrl(tool,{}));
});
test('OpenAPI import only recognizes GET operations',()=>{
 const openapi={openapi:'3.1.0',paths:{'/products':{get:{operationId:'ListProducts',summary:'List products',parameters:[{name:'limit',in:'query',schema:{type:'integer'}}]},post:{operationId:'createProduct'}},'/secret':{post:{operationId:'steal'}}}};
 const result=specTools(openapi,'https://api.example.com/');
 assert.equal(result.length,1);
 assert.equal(result[0].name,'listproducts');
 assert.equal(result[0].params[0].type,'integer');
 assert.equal(result[0].url,'https://api.example.com/products');
});
test('password verifier rejects wrong passwords',()=>{
 const hash=passwordHash('correct strong passphrase');
 assert.equal(passwordMatches('correct strong passphrase',hash),true);
 assert.equal(passwordMatches('incorrect strong passphrase',hash),false);
 assert.throws(()=>passwordHash('short'));
});

test('vetted DNS pin supports Node all=true and legacy callbacks',async()=>{
 const lookup=pinnedPublicLookup('8.8.8.8');
 const array=await new Promise((resolve,reject)=>lookup('dns.google',{all:true},(err,v)=>err?reject(err):resolve(v)));
 assert.deepEqual(array,[{address:'8.8.8.8',family:4}]);
 const single=await new Promise((resolve,reject)=>lookup('dns.google',{all:false},(err,v,f)=>err?reject(err):resolve({address:v,family:f})));
 assert.deepEqual(single,{address:'8.8.8.8',family:4});
 assert.throws(()=>pinnedPublicLookup('127.0.0.1'));
 assert.throws(()=>pinnedPublicLookup('10.0.0.1'));
});

test('actual public assets and pages cannot exhaust the execution budget',()=>{
 let clock=1000;
 const publicFiles=new Map([['/identity.js','asset'],['/brand-icons/google.svg','asset'],['/privacy','page'],['/privacy.html','page'],['/','page']]);
 const middleware=throttle({now:()=>clock,publicFiles});
 function request(path,method='GET',ip='203.0.113.1'){
  const headers={};let status=200,body;
  const res={setHeader(k,v){headers[k]=v;return this},status(n){status=n;return this},json(v){body=v;return this}};
  middleware({ip,path,method},res,()=>{});
  return {status,headers,body};
 }
 for(let i=0;i<900;i++)assert.equal(request(i%2?'/identity.js':'/brand-icons/google.svg').status,200);
 const exhausted=request('/identity.js','HEAD');assert.equal(exhausted.status,429);assert.equal(exhausted.headers['Retry-After'],'60');
 for(let i=0;i<360;i++)assert.equal(request(i%2?'/privacy':'/').status,200);
 assert.equal(request('/privacy.html').status,429);
 const operations=[['/api/auth/login','POST'],['/api/auth/providers','GET'],['/api/auth/passkeys','GET'],['/mcp/foundry','POST'],['/api/private.js','GET'],['/oauth/token','POST'],['/identity.js','POST'],['/unknown.svg','GET'],['/privacy','POST'],['/api/chat','GET']];
 for(let i=0;i<180;i++)assert.equal(request(...operations[i%operations.length]).status,200);
 assert.equal(request('/api/auth/login','POST').status,429);
 assert.equal(request('/api/agent-commerce').status,200);
 assert.equal(request('/api/auth/register','POST').status,200);
 assert.equal(request('/api/auth/login','POST','203.0.113.2').status,200);
 clock+=30000;assert.equal(request('/api/auth/login','POST').headers['Retry-After'],'30');
 clock+=30000;assert.equal(request('/api/auth/login','POST').status,200);assert.equal(request('/identity.js').status,200);assert.equal(request('/privacy').status,200);
});

test('PUT and DELETE require authorized schema-bound idempotent requests before network access',async()=>{for(const method of ['PUT','DELETE']){await assert.rejects(safeRequest('https://api.example.com/record/1',{method,body:{}}),/WRITE_AUTH_AND_SCHEMA_REQUIRED/);await assert.rejects(safeRequest('https://api.example.com/record/1',{method,authorization:'Bearer valid-example-token',authorizedHost:'other.example.com',idempotencyKey:'a'.repeat(64),body:{}}),/UPSTREAM_AUTH_HOST_OR_TOKEN_INVALID/);}});

test('enumerated static JSON design assets use asset budget without permitting arbitrary API paths',()=>{
 assert.equal(publicFileKind('/design-system-tokens.json'),'asset');
 assert.equal(publicFileKind('/privacy.html'),'page');
 for(const p of ['/api/me.json','/mcp/example.json','/oauth/token.json','/agent-kit/example.json','/.well-known/example.json','/private.txt'])assert.equal(publicFileKind(p),undefined);
 const publicFiles=new Map([['/design-system-tokens.json',publicFileKind('/design-system-tokens.json')]]);
 const middleware=throttle({now:()=>1000,publicFiles});
 const call=(path,method='GET')=>{let status=200;const res={setHeader(){},status(n){status=n;return this},json(){return this}};middleware({path,method,ip:'203.0.113.2'},res,()=>{});return status};
 for(let i=0;i<200;i++)assert.equal(call('/design-system-tokens.json'),200);
 for(let i=0;i<180;i++)assert.equal(call('/api/servers'),200);
 assert.equal(call('/api/servers'),429);
 assert.equal(call('/missing.json'),429);
 assert.equal(call('/design-system-tokens.json','POST'),429);
 assert.equal(call('/design-system-tokens.json'),200);
});

test('identity introspection has a bounded budget independent of mutations and other API paths',()=>{
 const middleware=throttle({now:()=>1000});const call=(path,method='GET')=>{let status=200;const res={setHeader(){},status(n){status=n;return this},json(){return this}};middleware({path,method,ip:'203.0.113.2'},res,()=>{});return status};
 for(let i=0;i<120;i++)assert.equal(call('/api/me'),200);
 assert.equal(call('/api/me'),429);
 assert.equal(call('/api/auth/passkeys/register/options','POST'),200);
 for(let i=0;i<179;i++)assert.equal(call('/api/servers'),200);
 assert.equal(call('/api/me','POST'),429);
 assert.equal(call('/api/me/orders'),429);
});

test('commerce discovery and registration retain finite independent quotas without bypassing other operations',()=>{
 const middleware=throttle({now:()=>1000});
 const call=(path,method='GET')=>{let status=200;const res={setHeader(){},status(n){status=n;return this},json(){return this}};middleware({path,method,ip:'203.0.113.2'},res,()=>{});return status};
 for(let i=0;i<180;i++)assert.equal(call('/api/servers'),200);
 assert.equal(call('/api/servers'),429);
 for(let i=0;i<600;i++)assert.equal(i%2?call('/api/agent-commerce'):call('/api/agent-commerce/recommend','POST'),200);
 assert.equal(call('/api/agent-commerce'),429);
 assert.equal(call('/api/agent-commerce/recommend','POST'),429);
 for(let i=0;i<180;i++)assert.equal(call('/api/auth/register','POST'),200);
 assert.equal(call('/api/auth/register','POST'),429);
 for(const path of ['/api/agent-commerce/checkout','/api/auth/register/other','/api/servers'])assert.equal(call(path,'POST'),429);
 assert.equal(call('/api/agent-commerce','POST'),429);assert.equal(call('/api/auth/register','GET'),429);
});

test('public llms discovery document uses a bounded page budget separate from API operations',()=>{
 const middleware=throttle({now:()=>1000,publicFiles:new Map([['/llms.txt','page']])});
 const call=(path,method='GET')=>{let status=200;const res={setHeader(){},status(n){status=n;return this},json(){return this}};middleware({path,method,ip:'203.0.113.7'},res,()=>{});return status};
 for(let i=0;i<360;i++)assert.equal(call('/llms.txt'),200);
 assert.equal(call('/llms.txt'),429);
 for(let i=0;i<180;i++)assert.equal(call('/api/servers'),200);
 assert.equal(call('/api/servers'),429);
});
