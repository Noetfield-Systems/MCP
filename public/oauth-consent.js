document.getElementById('oauth-login')?.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;
 const data=new FormData(form),status=document.getElementById('oauth-login-status');
 try{const r=await fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:data.get('email'),password:data.get('password')})});if(!r.ok)throw Error('Sign-in failed');form.reset();location.reload();}
 catch{status.textContent='Unable to sign in. Check your credentials.';}finally{button.disabled=false;}
});
