// Android reads the result only on this exact first-party page. No native JS bridge.
const params=new URLSearchParams(location.hash.slice(1));
const action=params.get('action'),sitekey=params.get('site');
if(window.turnstile && /^[a-z]+$/.test(action) && /^[-_a-zA-Z0-9]{3,100}$/.test(sitekey)){
  window.turnstile.render('#check',{sitekey,action,size:'compact',
    callback:token=>{window.sehatResult=token},
    'expired-callback':()=>{window.sehatResult=null},
    'error-callback':()=>{document.getElementById('check').textContent='Check unavailable. Cancel and retry.'}});
}else document.getElementById('check').textContent='Unable to load. Cancel and retry.';
