import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowUpRight,ChevronLeft,ChevronRight,Pause,Play} from 'lucide-react'

export default function ClinicScene({slides}:{slides:{label:string,icon:string,url:string}[]}){
  const [index,setIndex]=useState(0)
  const [paused,setPaused]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [visible,setVisible]=useState(false)
  const [focused,setFocused]=useState(false)
  const host=useRef<HTMLDivElement>(null)
  const hover=useRef<number | undefined>(undefined)
  const total=slides.length
  const {icon,label,url}=slides[index]
  const running=visible&&!paused&&!focused
  function move(step:number){setIndex(i=>(i+step+total)%total)}
  function cancel(){clearTimeout(hover.current)}
  useEffect(()=>{
    const el=host.current!
    let inside=false
    const sync=()=>setVisible(inside&&!document.hidden)
    const observer=new IntersectionObserver(([entry])=>{inside=entry.isIntersecting;sync()})
    observer.observe(el)
    document.addEventListener('visibilitychange',sync)
    return ()=>{cancel();observer.disconnect();document.removeEventListener('visibilitychange',sync)}
  },[])
  useEffect(()=>{
    if(!running)return
    const id=setTimeout(()=>setIndex(i=>(i+1)%total),10000)
    return ()=>clearTimeout(id)
  },[index,running,total])
  useEffect(()=>{
    if(!visible)return
    let closed=false,dispose:(()=>void)|undefined
    const load=()=>import('./organScene').then(({mount})=>{
      if(!closed)dispose=mount(host.current!,icon,!paused)
    }).catch(()=>{/* Keep the local image on devices without WebGL. */})
    // Let the lightweight specialty illustration paint before fetching WebGL.
    const timer=window.setTimeout(load,350)
    return ()=>{clearTimeout(timer);closed=true;dispose?.()}
  },[icon,visible,paused])
  return <aside className="organ" aria-label="Explore specialties" aria-roledescription="carousel"
    onFocus={e=>setFocused(e.target.matches(':focus-visible'))} onBlur={()=>setFocused(false)}>
    <Link to={url} aria-label={'Find doctors for '+label}>
      <div ref={host} className="organ-stage" aria-hidden="true">
        <img src={'/medical/'+icon+'.png'} alt="" width="180" height="180"/>
      </div>
      <span className="organ-caption" aria-live={running?'off':'polite'}>
        <span>Find a specialist<strong>{label}</strong></span><ArrowUpRight/>
      </span>
    </Link>
    {[-1,1].map(step=><button key={step} type="button" className={step<0?'prev':'next'}
      aria-label={step<0?'Previous specialty':'Next specialty'}
      onPointerEnter={e=>{if(e.pointerType==='mouse'){cancel();hover.current=window.setTimeout(()=>move(step),450)}}}
      onPointerLeave={cancel} onPointerDown={cancel} onClick={()=>move(step)}>
      {step<0?<ChevronLeft/>:<ChevronRight/>}
    </button>)}
    <button type="button" className="play" aria-label={paused?'Play carousel':'Pause carousel'} onClick={()=>setPaused(!paused)}>
      {paused?<Play size={16}/>:<Pause size={16}/>}
    </button>
    <span className="organ-count" aria-hidden="true">0{index+1} / 0{total}</span>
  </aside>
}
