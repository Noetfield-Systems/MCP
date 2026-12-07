// Reuse Foundry's Stripe customer binding. Never accept a caller-supplied price ID.
export const AGENT_PRICE_KEYS=Object.freeze({
 'lead-starter':'STRIPE_LEAD_STARTER_PRICE_ID','lead-professional':'STRIPE_LEAD_PROFESSIONAL_PRICE_ID','lead-business':'STRIPE_LEAD_BUSINESS_PRICE_ID',
 'sales-starter':'STRIPE_SALES_STARTER_PRICE_ID','sales-professional':'STRIPE_SALES_PROFESSIONAL_PRICE_ID','sales-business':'STRIPE_SALES_BUSINESS_PRICE_ID',
 'combined-professional':'STRIPE_COMBINED_PROFESSIONAL_PRICE_ID'
});
const levels={starter:1,professional:2,business:3};
export function agentCatalog(env=process.env){
 const entries=Object.entries(AGENT_PRICE_KEYS).map(([plan,key])=>[plan,env[key]||'']);
 const valid=entries.every(([,p])=>/^price_[A-Za-z0-9]+$/.test(p))&&new Set(entries.map(([,p])=>p)).size===7&&!entries.some(([,p])=>p===env.STRIPE_PRICE_ID);
 return valid?Object.fromEntries(entries):null;
}
export function priceIds(items){return (items?.data||[]).map(i=>typeof i.price==='string'?i.price:i.price?.id).filter(Boolean)}
export function deriveAgentEntitlements(subscriptions,catalog){
 const result={lead:null,sales:null};
 if(!catalog)return result;
 const lookup=new Map(Object.entries(catalog).map(([plan,id])=>[id,plan]));
 for(const s of subscriptions){
  // Entitlement, not evidence of settled money. No trials are configured by this checkout route.
  if(s.status!=='active'||s.collection_method!=='charge_automatically'||s.pause_collection)continue;
  for(const id of priceIds(s.items)){
   const plan=lookup.get(id);if(!plan)continue;
   const [product,tier]=plan.split('-');
   for(const target of product==='combined'?['lead','sales']:[product]){
    if(!result[target]||levels[tier]>levels[result[target]])result[target]=tier;
   }
  }
 }
 return result;
}
export function affectsFoundry(event,price){
 if(!price)return false;
 return [...priceIds(event.data?.object?.items),...priceIds(event.data?.previous_attributes?.items)].includes(price);
}
export async function allCustomerSubscriptions(stripe,customer){
 const out=[];let cursor;
 for(let page=0;page<20;page++){
  const data=await stripe.subscriptions.list({customer,status:'all',limit:100,...(cursor?{starting_after:cursor}:{})},{timeout:10000});
  if(!Array.isArray(data.data))throw Error('Invalid subscription response');
  for(const s of data.data){
   if(s.items?.has_more){let items=[],after;
    for(let j=0;j<20;j++){const p=await stripe.subscriptionItems.list({subscription:s.id,limit:100,...(after?{starting_after:after}:{})},{timeout:10000});items.push(...p.data);if(!p.has_more){s.items={data:items,has_more:false};break}after=p.data.at(-1)?.id;if(!after||j===19)throw Error('Incomplete subscription items');}
   }
   out.push(s);
  }
  if(!data.has_more)return out;
  cursor=data.data.at(-1)?.id;if(!cursor)throw Error('Incomplete subscription list');
 }
 throw Error('Subscription pagination exceeded');
}
export function foundryPlan(subscriptions,price){
 return subscriptions.some(s=>['active','trialing'].includes(s.status)&&priceIds(s.items).includes(price))?'pro':'free';
}
export async function updateFoundrySubscription(client,stripe,event,price){
 if(!stripe||!affectsFoundry(event,price))return false;
 const customer=event.data.object.customer;if(typeof customer!=='string')throw Error('Invalid Stripe customer');
 // Serialize reconciliation per account; fetch current Stripe state rather than trust event order.
 const a=await client.query('SELECT id FROM accounts WHERE stripe_customer_id=$1 FOR UPDATE',[customer]);
 if(!a.rowCount)return false;
 const plan=foundryPlan(await allCustomerSubscriptions(stripe,customer),price);
 await client.query('UPDATE accounts SET plan=$1 WHERE id=$2',[plan,a.rows[0].id]);return true;
}
// Stripe may deliver subscription.created before checkout.session.completed.
// Bind only a real subscription in this account's recognized catalog, then
// reconcile Foundry Pro from current provider state instead of event ordering.
export async function reconcileCompletedCheckout(client,stripe,session,foundryPrice,catalog){
 if(!stripe||session?.mode!=='subscription'||typeof session.customer!=='string'||typeof session.subscription!=='string'||typeof session.client_reference_id!=='string')return false;
 const known=new Set([foundryPrice,...Object.values(catalog||{})].filter(Boolean));
 if(!known.size)return false;
 const account=await client.query('SELECT id,stripe_customer_id FROM accounts WHERE id::text=$1 FOR UPDATE',[session.client_reference_id]);
 if(!account.rowCount)return false;
 const a=account.rows[0];
 if(a.stripe_customer_id&&a.stripe_customer_id!==session.customer)return false;
 const subscriptions=await allCustomerSubscriptions(stripe,session.customer);
 const sub=subscriptions.find(s=>s.id===session.subscription);
 if(!sub)throw Error('Checkout subscription not yet visible');
 const prices=priceIds(sub.items);
 if(!prices.some(p=>known.has(p)))return false;
 // All new Agent and Foundry checkouts bind the customer before session creation.
 // A public Payment Link may carry a visitor-controlled client_reference_id.
 // Only grandfathered, server-created Foundry checkout sessions may establish
 // an initial binding here; a signed webhook alone cannot authorize new linkage.
 if(!a.stripe_customer_id){
  const legacyFoundry=!!foundryPrice&&prices.includes(foundryPrice)&&!session.payment_link&&!session.metadata?.foundry_agent_plan&&!session.metadata?.foundry_checkout_attempt;
  if(!legacyFoundry)return false;
 }
 await client.query('UPDATE accounts SET stripe_customer_id=$1 WHERE id=$2 AND (stripe_customer_id IS NULL OR stripe_customer_id=$1)',[session.customer,a.id]);
 if(foundryPrice&&prices.includes(foundryPrice)){
  await client.query('UPDATE accounts SET plan=$1 WHERE id=$2',[foundryPlan(subscriptions,foundryPrice),a.id]);
 }
 return true;
}
export function planTargets(plan){return plan.startsWith('combined-')?['lead','sales']:[plan.split('-')[0]]}
export function overlapsPlan(a,b){return planTargets(a).some(x=>planTargets(b).includes(x))}
export async function openAgentSessions(stripe,customer,catalog){
 const result=[];let cursor;
 for(let page=0;page<20;page++){
  const data=await stripe.checkout.sessions.list({customer,status:'open',limit:100,...(cursor?{starting_after:cursor}:{})},{timeout:10000});
  if(!Array.isArray(data.data))throw Error('Invalid checkout list');
  for(const s of data.data){let plan=s.metadata?.foundry_agent_plan;if(s.mode!=='subscription')continue;
   // Recognize a pre-upgrade Foundry session only by its actual line item, not email or metadata guessing.
   if(!plan&&catalog['foundry-pro']&&stripe.checkout.sessions.listLineItems){const items=await stripe.checkout.sessions.listLineItems(s.id,{limit:100},{timeout:10000});if(items.has_more)throw Error('Incomplete checkout line items');if(priceIds(items).includes(catalog['foundry-pro']))plan='foundry-pro';}
   if(Object.hasOwn(catalog,plan))result.push({session:s,plan});}
  if(!data.has_more)return result;
  cursor=data.data.at(-1)?.id;if(!cursor)throw Error('Incomplete checkout list');
 }
 throw Error('Checkout pagination exceeded');
}
export async function agentPortal(stripe,customer,base){
 if(!customer)throw Error('NO_BILLING_CUSTOMER');
 const s=await stripe.billingPortal.sessions.create({customer,return_url:base+'/agent-billing'},{timeout:10000});
 if(!s.url)throw Error('PORTAL_UNAVAILABLE');return {url:s.url};
}
export async function agentCheckout(pool,stripe,user,plan,catalog,base,{foundry=false,foundryPrice=null}={}){
 if(!catalog||!Object.hasOwn(catalog,plan)||foundry!== (plan==='foundry-pro'))throw Error('Invalid or unavailable plan');
 const scopeCatalog=foundryPrice?{...catalog,'foundry-pro':foundryPrice}:catalog;
 const returnPath=foundry?'/?billing=':'/agent-billing?agent_billing=';
 const db=await pool.connect();let locked=false,inTransaction=false;
 try{
  // One session-level lock spans durable attempt reservation and the remote call.
  // The account row is never held while waiting for a competing agent checkout.
  await db.query("SELECT pg_advisory_lock(hashtextextended($1, 0))",['agent-checkout:'+user.id]);locked=true;
  await db.query('BEGIN');inTransaction=true;
  const r=await db.query('SELECT id,email,stripe_customer_id FROM accounts WHERE id=$1 FOR UPDATE',[user.id]);
  if(!r.rowCount)throw Error('Account unavailable');
  let customer=r.rows[0].stripe_customer_id;
  if(!customer){
   const c=await stripe.customers.create({email:r.rows[0].email,metadata:{foundry_account_id:user.id}},{idempotencyKey:'foundry-agent-customer-'+user.id,timeout:10000});
   customer=c.id;await db.query('UPDATE accounts SET stripe_customer_id=$1 WHERE id=$2',[customer,user.id]);
  }
  const subscriptions=await allCustomerSubscriptions(stripe,customer);
  const overlaps=subscriptions.some(s=>!['canceled','incomplete_expired'].includes(s.status)&&priceIds(s.items).some(id=>{
   const old=Object.keys(scopeCatalog).find(k=>scopeCatalog[k]===id);return old&&overlapsPlan(old,plan);
  }));
  const conflict=code=>{const e=Error(code);e.code=code;throw e};
  if(overlaps)conflict('EXISTING_SUBSCRIPTION');
  const open=await openAgentSessions(stripe,customer,scopeCatalog);
  const matching=open.find(x=>x.plan===plan);
  if(matching?.session.url){await db.query('UPDATE agent_checkout_attempts SET session_id=$1 WHERE account_id=$2 AND id::text=$3 AND session_id IS NULL',[matching.session.id,user.id,matching.session.metadata?.foundry_checkout_attempt||'']);await db.query('COMMIT');inTransaction=false;return {url:matching.session.url,checkout_session_id:matching.session.id,reused:true}}
  if(open.some(x=>overlapsPlan(x.plan,plan)))conflict('PENDING_CHECKOUT');
  // A stable attempt survives lost responses. Unknown attempts are never blindly
  // recreated after the Stripe idempotency retention window.
  const previous=(await db.query('SELECT * FROM agent_checkout_attempts WHERE account_id=$1 ORDER BY created_at DESC',[user.id])).rows;
  // Resolve old ambiguous attempts only after Stripe confirms no matching open session or live subscription.
  // An attempt beyond 25 hours cannot have a default 24-hour open session still valid.
  for(const x of previous.filter(x=>!x.session_id&&!x.resolved_at&&overlapsPlan(x.plan,plan)&&Date.now()-new Date(x.created_at).getTime()>25*3600000)){
   await db.query('UPDATE agent_checkout_attempts SET resolved_at=now() WHERE id=$1 AND account_id=$2 AND session_id IS NULL',[x.id,user.id]);x.resolved_at=true;
  }
  const pending=previous.find(x=>overlapsPlan(x.plan,plan)&&!x.session_id&&!x.resolved_at);
  let attempt;
  if(pending){
   if(pending.plan!==plan||Date.now()-new Date(pending.created_at).getTime()>20*3600000)conflict('PENDING_CHECKOUT');
   attempt=pending.id;
  }else{
   attempt=(await db.query('INSERT INTO agent_checkout_attempts(account_id,plan) VALUES($1,$2) RETURNING id',[user.id,plan])).rows[0].id;
  }
  await db.query('COMMIT');inTransaction=false;
  const session=await stripe.checkout.sessions.create({customer,mode:'subscription',line_items:[{price:catalog[plan],quantity:1}],client_reference_id:user.id,metadata:{foundry_agent_plan:plan,foundry_checkout_attempt:attempt},subscription_data:{metadata:{foundry_agent_plan:plan}},success_url:base+returnPath+'success',cancel_url:base+returnPath+'cancel'},{idempotencyKey:'foundry-agent-checkout-'+attempt,timeout:10000});
  if(!session.id||!session.url)throw Error('Invalid checkout session');
  await db.query('UPDATE agent_checkout_attempts SET session_id=$1 WHERE id=$2 AND account_id=$3',[session.id,attempt,user.id]);
  return {url:session.url,checkout_session_id:session.id,reused:!!pending};
 }catch(e){if(inTransaction)await db.query('ROLLBACK');throw e}finally{
  let releaseError; if(locked){try{await db.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))",['agent-checkout:'+user.id])}catch(e){releaseError=e}}
  db.release(releaseError);
 }
}
