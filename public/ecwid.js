const status=document.getElementById('status'),notice=document.getElementById('notice'),form=document.getElementById('prepare'),disconnect=document.getElementById('disconnect'),instructions=document.getElementById('instructions');
document.getElementById('endpoint').textContent=location.origin+'/mcp/ecwid';
const result=new URLSearchParams(location.search).get('result');
if(result)notice.textContent=result==='connected'?'Installation completed.':'Installation not completed. Start again in this browser.';
history.replaceState(null,'',location.pathname);
async function refresh(){
  form.hidden=true;disconnect.hidden=true;
  try{const r=await fetch('/api/integrations/ecwid/status',{cache:'no-store'});
    if(r.status===401){status.textContent='Sign in to Foundry first.';return;}
    if(!r.ok)throw Error();
    const d=await r.json();
    status.textContent=d.connected?'Connected to store '+d.store_id+' · read_catalog':d.configured?'Ready for development-store installation.':'Provider credentials are not configured on this deployment.';
    form.hidden=!d.configured||d.connected;disconnect.hidden=!d.connected;
  }catch{status.textContent='Unable to retrieve connection status.';}
}
form.addEventListener('submit',async e=>{
  e.preventDefault();form.querySelector('button').disabled=true;
  try{const r=await fetch('/api/integrations/ecwid/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({store_id:document.getElementById('store').value})});
    if(!r.ok)throw Error();instructions.hidden=false;notice.textContent='Installation prepared for ten minutes.';
  }catch{notice.textContent='Unable to prepare installation.';}finally{form.querySelector('button').disabled=false;}
});
disconnect.addEventListener('click',async()=>{
  disconnect.disabled=true;
  try{const r=await fetch('/api/integrations/ecwid',{method:'DELETE'});if(!r.ok)throw Error();notice.textContent='Local connection removed. Uninstall the app in Ecwid to revoke the provider token.';instructions.hidden=true;await refresh();}
  catch{notice.textContent='Disconnect failed.';}finally{disconnect.disabled=false;}
});
refresh();