import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Pause, Play } from 'lucide-react'

export default function ClinicScene(){
 const host=useRef<HTMLDivElement>(null)
 const [paused,setPaused]=useState(true)
 const [available,setAvailable]=useState(true)
 useEffect(()=>{
   const el=host.current
   if(!el || !window.IntersectionObserver)return
   const media=matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)')
   let slow=false, frame=0, visible=false, revision=0, scene:{destroy():void}|undefined
   function stop(){
     cancelAnimationFrame(frame)
     revision++
     scene?.destroy()
     scene=undefined
   }
   async function sync(){
     stop()
     const current=revision
     if(slow || !el || !visible || !media.matches || document.hidden || paused)return
     try{
       if(!document.createElement('canvas').getContext('webgl2')){setAvailable(false);return}
       const [{default:waves},THREE]=await Promise.all([import('vanta/dist/vanta.waves.min.js'),import('three')])
       if(current!==revision)return
       const start=typeof waves==='function'?waves:(waves as {default:typeof waves}).default
       scene=start({el,THREE,mouseControls:false,touchControls:false,gyroControls:false,
         color:parseInt(getComputedStyle(el).getPropertyValue('--primary').trim().slice(1),16),
         waveHeight:9,waveSpeed:0.36,shininess:18,zoom:0.9,scale:2.5})
       setAvailable(!!el.querySelector('canvas'))
       const warm=performance.now()+700
       let frames=0
       function sample(now:number){
         if(current!==revision)return
         if(now>=warm)frames++
         if(now<warm+2000)frame=requestAnimationFrame(sample)
         else if(frames<80){
           slow=true
           stop()
           setAvailable(false)
         }
       }
       frame=requestAnimationFrame(sample)
     }catch(error){console.warn('Scene unavailable',error);stop();setAvailable(false)}
   }
   const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;void sync()})
   observer.observe(el)
   media.addEventListener('change',sync)
   document.addEventListener('visibilitychange',sync)
   return ()=>{stop();observer.disconnect();media.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)}
 },[paused])
 return <aside className="clinic-scene">
   <div ref={host} className="clinic-waves" aria-hidden />
   <Link to="/hospitals">
     <img src="/medical/hospital.png" width="256" height="256" alt="" />
     <span><span>Explore Karachi</span><strong>Hospitals &amp; clinics</strong></span>
     <ArrowUpRight aria-hidden />
   </Link>
   {available && <button type="button" onClick={()=>setPaused(!paused)} aria-label={paused?'Play waves':'Pause waves'}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>}
 </aside>
}


