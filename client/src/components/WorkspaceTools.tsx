import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth, dashboardPath } from '../lib/auth';

export function WorkspaceTools({portal}:{portal:boolean}) {
  const {user}=useAuth();
  const loc=useLocation();
  const dialog=useRef<HTMLDialogElement>(null);
  const [term,setTerm]=useState('');
  const [online,setOnline]=useState(navigator.onLine);
  const [compact,setCompact]=useState(()=>{try{return localStorage.getItem('sehat-density')==='compact'}catch{return false}});
  const links=[['Find doctors','/doctors'],['Find hospitals','/hospitals'],['Karachi map','/karachi-map']];
  if(user) links.unshift(['Dashboard',dashboardPath(user.role)]);
  if(user?.role==='patient') links.push(['Appointments and tokens','/patient?tab=appointments'],['Refunds','/patient?tab=refunds'],['Payments','/patient?tab=payments']);
  const matches=links.filter(([name])=>name.toLowerCase().includes(term.trim().toLowerCase()));
  function open(){setTerm('');dialog.current?.showModal();dialog.current?.querySelector('input')?.focus()}
  useEffect(()=>{dialog.current?.close()},[loc]);
  useEffect(()=>{
    document.documentElement.dataset.density=compact?'compact':'comfortable';
    try{localStorage.setItem('sehat-density',document.documentElement.dataset.density)}catch{/* Storage disabled. Keep this session's choice. */}
  },[compact]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(innerWidth<768 || e.defaultPrevented || e.repeat || document.querySelector('dialog[open],[role="dialog"]'))return;
      if(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))return;
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open()}
      if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        const input=document.querySelector<HTMLInputElement>('main input[type=search],main input[placeholder^="Search"],main input[aria-label^="Search"]');
        if(input)input.focus();else open();
      }
    }
    function sync(){setOnline(navigator.onLine)}
    window.addEventListener('keydown',key);
    window.addEventListener('online',sync);window.addEventListener('offline',sync);
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('online',sync);window.removeEventListener('offline',sync)};
  },[]);
  return <>
    {!online && <p role="status" className="bg-sehat-50 p-3 text-center">Offline. Reconnect to check current availability or submit changes.</p>}
    {portal && <div className="mx-auto hidden w-full max-w-7xl items-center justify-end gap-2 px-6 pt-2 md:flex">
      <button className="btn-ghost" aria-pressed={compact} onClick={()=>setCompact(!compact)}>{compact?'Compact':'Comfortable'} rows</button>
      <button className="btn-secondary" onClick={open}>Quick links <kbd>Ctrl K</kbd></button>
    </div>}
    <dialog ref={dialog} className="m-auto w-full max-w-md rounded-xl bg-ink-paper p-5 text-ink-900 shadow-xl" aria-label="Quick links">
      <div className="mb-2 flex items-center justify-between"><strong>Quick links</strong><button className="btn-ghost" onClick={()=>dialog.current?.close()}>Close</button></div>
      <input className="input mb-2" aria-label="Search quick links" value={term} onChange={e=>setTerm(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')dialog.current?.querySelector('a')?.click()}}/>
      {matches.map(([label,url])=>url==='/karachi-map'?<a key={url} href={url} className="btn-ghost w-full justify-start">{label}</a>:<Link key={url} className="btn-ghost w-full justify-start" to={url} onClick={()=>dialog.current?.close()}>{label}</Link>)}
      {!matches.length&&<p>No matching links</p>}
    </dialog>
  </>;
}
