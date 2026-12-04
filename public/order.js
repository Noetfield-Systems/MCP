const $=s=>document.querySelector(s);const token=location.pathname.split('/').pop();
async function request(path,method='GET',body){const r=await fetch(path,{method,headers:method==='POST'?{'Content-Type':'application/json'}:{},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});const x=await r.json();if(!r.ok)throw Error(x.error||'ORDER_UNAVAILABLE');return x;}
async function load(){
 try{
 const x=await request('/api/orders/'+encodeURIComponent(token));const order=x.order;
 $('#order-title').textContent='Scoped MCP integration implementation';
 $('#order-price').textContent=new Intl.NumberFormat('en-CA',{style:'currency',currency:order.currency.toUpperCase()}).format(order.amount_cents/100);
 $('#order-description').textContent=order.description;
 $('#order-status').textContent='Order status: '+order.status.replaceAll('_',' ')+(order.refunded_cents>0?' · Refund recorded: '+new Intl.NumberFormat('en-CA',{style:'currency',currency:order.currency.toUpperCase()}).format(order.refunded_cents/100):'');
 $('#order-schedule').textContent=(order.requested_start_date?'Requested: '+order.requested_start_date+'. ':'No date requested. ')+(order.confirmed_start_date?'Agreed start: '+order.confirmed_start_date+'.':'No confirmed start date yet.');
 $('#order-start-form').hidden=!['offered','checkout_pending','paid'].includes(order.status);
 $('#order-start-date').value=order.requested_start_date||'';
 $('#order-start-date').min=new Date().toISOString().slice(0,10);
 $('#order-delivery').textContent=order.accepted_at?'Customer-accepted delivery recorded: '+new Date(order.accepted_at).toLocaleDateString('en-CA')+'.':order.status==='paid'?'Payment verified; delivery acceptance not yet recorded.':'Delivery acceptance is tracked separately from payment.';
 const btn=$('#order-checkout');
 btn.disabled=!x.checkout_available||!['offered','checkout_pending'].includes(order.status);
 if(['paid','fulfilled'].includes(order.status)){btn.textContent='Payment verified';$('#order-feedback').textContent='A signed payment event was recorded. Your project delivery is tracked separately.';}
 else if(order.status==='refunded'){btn.textContent='Refund recorded';}
 else if(!x.checkout_available){btn.textContent='Checkout not yet configured';$('#order-feedback').textContent='No payment can be collected on this link until the merchant payment configuration is complete.';}
 else if(order.status==='failed'){btn.textContent='Request updated quote';}
 }catch(e){$('#order-title').textContent='Quote not found';$('#order-feedback').textContent=e.message;}
}
$('#order-checkout').addEventListener('click',async()=>{const btn=$('#order-checkout');btn.disabled=true;$('#order-feedback').textContent='Creating a secure one-time Checkout Session…';try{const x=await request('/api/orders/'+encodeURIComponent(token)+'/checkout','POST');if(!x.url||!x.url.startsWith('https://checkout.stripe.com/'))throw Error('INVALID_CHECKOUT_DESTINATION');location.assign(x.url);}catch(e){if(e.message==='PAYMENT_CONFIRMATION_PENDING'){btn.textContent='Awaiting payment confirmation';$('#order-feedback').textContent='Stripe has completed this Checkout session. No new payment has been requested. Refresh this page to see the signed payment confirmation.';return;}if(e.message==='ORDER_NOT_PAYABLE'){await load();return;}$('#order-feedback').textContent=e.message==='CHECKOUT_IN_PROGRESS'?'A checkout request is already in progress. Try again shortly.':'Unable to open checkout: '+e.message;btn.disabled=false;}});
$('#order-start-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{await request('/api/orders/'+encodeURIComponent(token)+'/start-date','POST',{start_date:$('#order-start-date').value});await load();$('#order-start-feedback').textContent='Date request recorded. Your booking is not confirmed until we agree the start date.';}catch(e){$('#order-start-feedback').textContent='Unable to save date: '+e.message;}finally{button.disabled=false;}});
load();
