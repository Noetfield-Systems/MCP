const form=document.querySelector('#pb-download-form');
form?.addEventListener('submit',async e=>{
 e.preventDefault();if(!form.reportValidity())return;
 const button=form.querySelector('button'), status=document.querySelector('#pb-download-status'), fd=new FormData(form);
 button.disabled=true;status.textContent='Preparing your publication…';
 const params=new URLSearchParams(location.search);
 const attribution=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].map(k=>[k,params.get(k)||'']));
 try{
  const res=await fetch('/api/publications/from-api-to-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({full_name:fd.get('full_name'),email:fd.get('email'),company:fd.get('company'),job_title:fd.get('job_title'),nickname:fd.get('nickname'),delivery_consent:fd.has('delivery_consent'),marketing_consent:fd.has('marketing_consent'),attribution})});
  if(!res.ok||!res.headers.get('content-type')?.includes('application/pdf')||!res.headers.get('X-Publication-Reference'))throw Error('Download unavailable. Please retry.');
  const blob=await res.blob();if(!blob.size)throw Error('Empty publication response.');
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='MCP-Foundry-From-API-to-Agent.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  status.textContent='Your request was recorded and the PDF was sent to your browser.';
 }catch(error){status.textContent=error.message||'Download unavailable. Please retry.';}finally{button.disabled=false;}
});
