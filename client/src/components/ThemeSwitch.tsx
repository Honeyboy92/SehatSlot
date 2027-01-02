import { useSyncExternalStore } from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';

const modes=['system','light','dark'] as const;
type Mode=typeof modes[number];
const key='sehat-theme';
const media=window.matchMedia('(prefers-color-scheme: dark)');
let mode:Mode='system';
const listeners=new Set<()=>void>();
function apply(){
  const dark=mode==='dark'||(mode==='system'&&media.matches);
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#10221e':'#0e7966');
  listeners.forEach(fn=>fn());
}
function read(){
  try{const stored=localStorage.getItem(key);mode=stored==='dark'||stored==='light'?stored:'system'}catch{/* Session only */}
  apply();
}
read();
window.addEventListener('storage',e=>{if(!e.key||e.key===key)read()});
media.addEventListener('change',apply);
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}

export function ThemeSwitch(){
  const active=useSyncExternalStore(subscribe,()=>mode,()=> 'system' as Mode);
  const Icon=active==='system'?Monitor:active==='dark'?Moon:Sun;
  return <label className="theme-switch" title={'Theme: '+active}>
    <Icon size={19} aria-hidden/>
    <select aria-label="Colour theme" value={active} onChange={event=>{
      mode=event.target.value as Mode;
      try{localStorage.setItem(key,mode)}catch{/* Session only */}
      apply();
    }}>
      <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
    </select>
  </label>
}
