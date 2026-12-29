type Widget={render:(el:HTMLElement,opts:Record<string,unknown>)=>string,remove:(id:string)=>void};
declare global { interface Window {turnstile?:Widget} }

let loading:Promise<Widget>|undefined;
function widget(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  return loading??=new Promise<Widget>((resolve,reject)=>{
    const script=document.createElement('script');
    const fail=()=>{script.remove();loading=undefined;reject(new Error('Security check could not load. Please retry.'))};
    const timer=setTimeout(fail,15000);
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=()=>{clearTimeout(timer);if(window.turnstile)resolve(window.turnstile);else fail()};
    script.onerror=()=>{clearTimeout(timer);fail()};
    document.head.append(script);
  });
}
export async function challenge(sitekey:string,action:string){
  const api=await widget();
  return new Promise<string>((resolve,reject)=>{
    const dialog=document.createElement('dialog');
    dialog.setAttribute('aria-label','Security verification');
    dialog.className='rounded-2xl p-3 shadow-lg backdrop:bg-black/40';
    const title=document.createElement('h2');
    title.textContent='Security check';
    title.className='font-semibold mb-2';
    const box=document.createElement('div');
    const cancel=document.createElement('button');
    cancel.textContent='Cancel';cancel.type='button';cancel.className='btn-secondary mt-2';
    let id:string|undefined,done=false;
    const finish=(token?:string)=>{
      if(done)return;
      done=true;
      clearTimeout(timeout);
      if(id)api.remove(id);
      dialog.close();dialog.remove();
      if(token)resolve(token);else reject(new Error('Security check incomplete. Please retry.'));
    };
    const timeout=setTimeout(()=>finish(),120000);
    cancel.onclick=dialog.oncancel=()=>finish();
    dialog.append(title,box,cancel);document.body.append(dialog);
    try{
      dialog.showModal();
      id=api.render(box,{sitekey,action,size:window.innerWidth<360?'compact':'normal',
        callback:(token:string)=>finish(token),'error-callback':()=>finish(),'expired-callback':()=>finish()});
    }catch{finish()}
  });
}
