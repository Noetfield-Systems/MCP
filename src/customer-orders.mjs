import express from 'express';
import {q,requireAuth} from './db.mjs';
import {validateOrderStartDate} from './order-acceptance.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const eligible="o.status IN ('paid','fulfilled','refunded') AND o.completed_at IS NOT NULL AND o.stripe_payment_intent_id IS NOT NULL";
export function customerOrdersRouter(){
 const router=express.Router();
 // Exact verified email match. Never return quote tokens, processor IDs,
 // contact data, internal delivery references or other customer's orders.
 router.get('/api/me/orders',requireAuth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  const a=(await q('SELECT email_verified_at FROM accounts WHERE id=$1',[req.user.id])).rows[0];
  if(!a?.email_verified_at)return res.status(403).json({error:'VERIFIED_EMAIL_REQUIRED'});
  const {rows}=await q(`SELECT o.id,o.description,o.offer_type,o.amount_cents,o.currency,o.status,o.completed_at,o.accepted_at,o.refunded_cents,
   o.requested_start_date::text AS requested_start_date,o.confirmed_start_date::text AS confirmed_start_date
   FROM pilot_orders o JOIN pilot_leads l ON l.id=o.lead_id JOIN accounts a ON a.email=l.email
   WHERE a.id=$1 AND a.email_verified_at IS NOT NULL AND ${eligible}
   ORDER BY o.completed_at DESC,o.id LIMIT 100`,[req.user.id]);
  res.json({orders:rows,source:'signed_payment_order_ledger',bank_settlement_verified:false});
 });
 router.post('/api/me/orders/:id/start-date',requireAuth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!uuid(req.params.id))return res.status(404).json({error:'ORDER_NOT_FOUND'});
  let day;try{day=validateOrderStartDate(req.body?.start_date)}catch(e){return res.status(400).json({error:e.message})}
  const {rows}=await q(`UPDATE pilot_orders o SET requested_start_date=$3::date,updated_at=now()
   FROM pilot_leads l,accounts a WHERE o.lead_id=l.id AND a.email=l.email AND a.id=$1
   AND a.email_verified_at IS NOT NULL AND o.id=$2 AND o.status='paid'
   AND o.completed_at IS NOT NULL AND o.stripe_payment_intent_id IS NOT NULL
   RETURNING o.requested_start_date::text AS requested_start_date,o.confirmed_start_date::text AS confirmed_start_date`,[req.user.id,req.params.id,day]);
  if(!rows.length)return res.status(404).json({error:'ORDER_NOT_FOUND'});
  res.json({schedule:rows[0],request_recorded:true,booking_confirmed:false});
 });
 return router;
}
