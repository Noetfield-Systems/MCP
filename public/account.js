import {authError} from './identity.js?v=2';const $=id=>document.getElementById(id);async function api(path,method='GET',body){const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(r.status===401?'SESSION_EXPIRED':d.error||'REQUEST_FAILED');return d}async function load(){
 const status=$('account-status'),content=$('account-content'),login=$('login-link'),errors=$('identity-error');
 status.textContent='Checking your account…';login.hidden=true;
 let me;
 try{me=window.FoundryAccount?.read?{account:await window.FoundryAccount.read()}:await api('/api/me');if(!me.account)throw Error('SESSION_EXPIRED')}catch(e){
  content.hidden=true;
  if(['LOGIN_REQUIRED','SESSION_EXPIRED','UNAUTHORIZED'].includes(e.message)){status.textContent='Sign in to manage your account.';login.hidden=false}
  else{status.textContent='Unable to check your account. Refresh to retry.';errors.textContent=authError(e.message)}
  return;
 }
 if(!me.account?.email){status.textContent='Unable to check your account. Refresh to retry.';return}
 status.textContent=me.account.email;content.hidden=false;
 await securityMethods();

}
for(const p of ['google','github'])$('link-'+p).onclick=async()=>{try{const d=await api('/api/auth/social/'+p+'/link','POST',{});location.assign(d.authorize_url)}catch(e){$('identity-error').textContent=authError(e.message)}};$('set-password').onsubmit=async e=>{e.preventDefault();try{await api('/api/auth/set-initial-password','POST',{password:$('backup-password').value});e.target.reset();await load()}catch(e){$('identity-error').textContent=authError(e.message)}};$('logout').onclick=async()=>{await api('/api/auth/logout','POST',{});location.assign('/#studio')};
import {passkeySupported,enrollPasskey,requestEmail} from './identity.js?v=2';
async function loadPasskeys(){
 const target=$('passkey-list');
 try{
  const list=await api('/api/auth/passkeys');target.replaceChildren();
  for(const item of list.passkeys){const row=document.createElement('div');row.className='identity-passkey-row';const label=document.createElement('span');label.textContent=item.label;const detail=document.createElement('small');detail.textContent='Added '+new Date(item.created_at).toLocaleDateString();label.append(detail);const button=document.createElement('button');button.type='button';button.textContent='Remove';button.onclick=async()=>{if(!confirm('Remove this passkey?'))return;try{await api('/api/auth/passkeys/'+encodeURIComponent(item.credential_id),'DELETE');await loadPasskeys()}catch(e){$('identity-error').textContent=authError(e.message)}};row.append(label,button);target.append(row)}
  if(!list.passkeys.length)target.textContent='No passkeys added yet.';
  return true;
 }catch(e){target.textContent='Unable to load passkeys. Refresh to retry.';return false}
}
async function securityMethods(){
 const [config,methods]=await Promise.allSettled([api('/api/auth/providers'),api('/api/auth/identities')]);
 if(methods.status==='fulfilled'){const m=methods.value;$('identity-list').textContent=[...(m.has_password?['Email and password']:[]),...m.providers.map(p=>p==='google'?'Google':'GitHub')].join(' · ');$('set-password').hidden=m.has_password;$('email-verification-status').textContent=m.email_verified?'Verified':'Not verified';$('verify-email').hidden=m.email_verified||config.status!=='fulfilled'||!config.value.email;if(config.status==='fulfilled')for(const p of ['google','github'])$('link-'+p).hidden=!config.value[p]||m.providers.includes(p)}
 else{$('identity-list').textContent='Sign-in methods unavailable. Refresh to retry.'}
 if(config.status==='fulfilled'&&config.value.passkey){$('account-passkey-section').hidden=false;$('enroll-passkey').disabled=!passkeySupported();await loadPasskeys()}
 else if(config.status==='rejected'){$('identity-error').textContent='Some account settings could not be loaded. Refresh to retry.'}
}

$('enroll-passkey').onclick=async()=>{const b=$('enroll-passkey');b.disabled=true;try{await enrollPasskey();$('identity-error').textContent=await loadPasskeys()?'Passkey added.':'Passkey added; list unavailable. Refresh to see it.'}catch(e){$('identity-error').textContent=e.name==='NotAllowedError'?'Passkey setup cancelled.':authError(e.message)}finally{b.disabled=false}};
$('verify-email').onclick=async()=>{try{await requestEmail('verify');$('identity-error').textContent='Check your email in this browser.'}catch(e){$('identity-error').textContent=authError(e.message)}};

async function loadCustomerOrders(){
 const target=$('customer-orders-list'),status=$('customer-orders-status');target.replaceChildren();
 try{
  const data=await api('/api/me/orders');status.textContent=data.orders.length?'':'No paid orders found for this verified email address.';
  const node=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
  for(const order of data.orders){
   const card=node('article');card.className='jm-panel';
   const money=v=>new Intl.NumberFormat('en-CA',{style:'currency',currency:order.currency.toUpperCase()}).format(v/100);
   card.append(node('h4',order.description),node('p',money(order.amount_cents)+' · '+order.status.replaceAll('_',' ')),
    node('p','Payment recorded: '+new Date(order.completed_at).toLocaleDateString()),
    node('p',order.refunded_cents>0?'Recorded refund: '+money(order.refunded_cents):''),
    node('p','Preferred start: '+(order.requested_start_date||'Not requested')+' · Agreed start: '+(order.confirmed_start_date||'Not confirmed')),
    node('p',order.accepted_at?'Customer acceptance recorded: '+new Date(order.accepted_at).toLocaleDateString():'Delivery acceptance not yet recorded.'));
   if(order.status==='paid'){
    const form=node('form'),label=node('label','Request a preferred start date'),input=node('input'),button=node('button','Request date'),feedback=node('p');input.type='date';input.required=true;input.min=new Date().toISOString().slice(0,10);input.value=order.requested_start_date||'';button.type='submit';button.className='jm-secondary';feedback.setAttribute('role','status');label.append(input);form.append(label,button,feedback);card.append(form);
    form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{await api('/api/me/orders/'+encodeURIComponent(order.id)+'/start-date','POST',{start_date:input.value});await loadCustomerOrders();status.textContent='Date request recorded. The start date is not confirmed until agreed.';}catch(err){feedback.textContent='Unable to save date: '+err.message}finally{button.disabled=false}};
   }
   target.append(card);
  }
 }catch(e){status.textContent=e.message==='VERIFIED_EMAIL_REQUIRED'?'Verify your checkout email above to view orders.':e.message==='LOGIN_REQUIRED'||e.message==='SESSION_EXPIRED'?'Sign in to view orders.':'Unable to load orders. Please refresh or contact support.'}
}
load().then(()=>{if(!$('account-content').hidden)return loadCustomerOrders()});
