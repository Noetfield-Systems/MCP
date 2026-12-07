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
export async function agentCheckout(pool,stripe,user,plan,catalog,base){
 if(!catalog||!Object.hasOwn(catalog,plan))throw Error('Invalid or unavailable plan');
 const db=await pool.connect();let customer;
 try{
  await db.query('BEGIN');
  const r=await db.query('SELECT id,email,stripe_customer_id FROM accounts WHERE id=$1 FOR UPDATE',[user.id]);
  if(!r.rowCount)throw Error('Account unavailable');
  customer=r.rows[0].stripe_customer_id;
  if(!customer){
   const c=await stripe.customers.create({email:r.rows[0].email,metadata:{foundry_account_id:user.id}},{idempotencyKey:'foundry-agent-customer-'+user.id,timeout:10000});
   customer=c.id;
   await db.query('UPDATE accounts SET stripe_customer_id=$1 WHERE id=$2',[customer,user.id]);
  }
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
 // Existing active or incomplete subscription should be managed, not silently duplicated.
 const subscriptions=await allCustomerSubscriptions(stripe,customer);
 const ids=new Set(Object.values(catalog));
 if(subscriptions.some(s=>!['canceled','incomplete_expired'].includes(s.status)&&priceIds(s.items).some(id=>ids.has(id)))){
  // Permit independent products, but refuse overlapping products/suite to avoid duplicate charges.
  const targets=plan.startsWith('combined-')?['lead','sales']:[plan.split('-')[0]];
  const overlaps=subscriptions.some(s=>!['canceled','incomplete_expired'].includes(s.status)&&priceIds(s.items).some(id=>{
   const old=Object.keys(catalog).find(k=>catalog[k]===id);return old&&(old.startsWith('combined-')||targets.includes(old.split('-')[0]));
  }));
  if(overlaps){const e=Error('Existing subscription');e.code='EXISTING_SUBSCRIPTION';throw e}
 }
 const session=await stripe.checkout.sessions.create({customer,mode:'subscription',line_items:[{price:catalog[plan],quantity:1}],client_reference_id:user.id,metadata:{foundry_agent_plan:plan},subscription_data:{metadata:{foundry_agent_plan:plan}},success_url:base+'/?agent_billing=success',cancel_url:base+'/?agent_billing=cancel'},{timeout:10000});
 return {url:session.url,checkout_session_id:session.id};
}
