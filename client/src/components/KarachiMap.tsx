import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPin {
  id: number; name: string; location: string; latitude: number | null; longitude: number | null;
  type?: string; address?: string;
}
type Area = {id:string; name:string; lat:number; lon:number};
type Point = Area & {kind:string; address:string; partner?:boolean};
type Directory = {points:Point[]; areas:Area[]};
const bounds = L.latLngBounds([24.735,66.86],[25.12,67.37]);
const centre:L.LatLngTuple = [24.91,67.085];
const key=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const coords=(p:Area):L.LatLngTuple=>[p.lat,p.lon];
const valid=(p:Area)=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&bounds.contains(coords(p));
const aliases:Record<string,string>={dha:'defence',defense:'defence',gulshan:'gulshaneiqbal',johar:'gulistanejauhar',jauhar:'gulistanejauhar',northkhi:'northkarachi',gulshaniqbal:'gulshaneiqbal',gulistanjohar:'gulistanejauhar'};
const empty:Directory={areas:[],points:[]};

export function KarachiMap({hospitals,height=360,search='',type='',directory=false,reset=0}:{
  hospitals:MapPin[];height?:number;search?:string;type?:string;directory?:boolean;reset?:number;
}) {
  const ref=useRef<HTMLDivElement>(null);
  const mapRef=useRef<L.Map|null>(null);
  const [source,setSource]=useState(empty);
  const [failed,setFailed]=useState(false);
  const [tileError,setTileError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [limit,setLimit]=useState(40);
  const [focus,setFocus]=useState<Point|null>(null);
  const [pending,setPending]=useState(directory);
  useEffect(()=>{
    if(!directory)return;
    const ac=new AbortController();
    setFailed(false);setPending(true);
    fetch('/karachi-directory.json',{signal:ac.signal,credentials:'omit'}).then(r=>{
      if(!r.ok)throw Error();return r.json();
    }).then((d:Directory)=>{
      if(!ac.signal.aborted)setSource({points:d.points.filter(valid),areas:d.areas.filter(valid)});
    }).catch(()=>{if(!ac.signal.aborted)setFailed(true)}).finally(()=>{if(!ac.signal.aborted)setPending(false)});
    return ()=>ac.abort();
  },[directory,retry]);

  const {points,area,missing}=useMemo(()=>{
    const partners:Point[]=hospitals.filter(h=>h.latitude!=null&&h.longitude!=null).map(h=>({
      id:'s'+h.id,name:h.name,lat:Number(h.latitude),lon:Number(h.longitude),
      address:[h.location,h.address].filter(Boolean).join(', '),kind:h.type==='clinic'?'clinic':'hospital',partner:true
    })).filter(valid);
    const q=key(search.trim());
    const term=Object.hasOwn(aliases,q)?aliases[q]:q;
    const area=q.length>=3 ? source.areas.find(a=>key(a.name)===term) ??
      source.areas.find(a=>key(a.name).startsWith(term)) : undefined;
    const matches=(p:Point)=>key(p.name+' '+p.address).includes(q) || key(p.name+' '+p.address).includes(term);
    const all=partners.concat(source.points.filter(p=>!partners.some(h=>key(h.name)===key(p.name)&&L.latLng(coords(p)).distanceTo(coords(h))<200)))
      .filter(p=>!type||p.kind===(type==='private'?'hospital':type));
    const points=area ? all.filter(p=>L.latLng(coords(p)).distanceTo(coords(area))<=3000)
      .sort((a,b)=>L.latLng(coords(a)).distanceTo(coords(area))-L.latLng(coords(b)).distanceTo(coords(area)))
      : all.filter(matches);
    return {points,area,missing:hospitals.length-partners.length};
  },[source,hospitals,search,type]);

  useEffect(()=>{
    if(!ref.current)return;
    const map=L.map(ref.current,{scrollWheelZoom:false,maxBounds:bounds,maxBoundsViscosity:1,
      minZoom:10,maxZoom:18,zoomAnimation:false,preferCanvas:true,zoomSnap:0.25,worldCopyJump:false}).setView(centre,11);
    mapRef.current=map;
    const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom:19,bounds,noWrap:true
    }).addTo(map);
    tiles.on('tileerror',()=>setTileError(true));
    tiles.on('tileload',()=>setTileError(false));
    const resize=()=>{
      if(mapRef.current!==map)return;
      map.invalidateSize({pan:false});
      map.setMinZoom(Math.max(10,map.getBoundsZoom(bounds,true)));
      map.panInsideBounds(bounds,{animate:false});
    };
    const observer=new ResizeObserver(resize);observer.observe(ref.current);resize();
    return ()=>{observer.disconnect();map.stop();map.remove();mapRef.current=null};
  },[]);

  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    const layer=L.layerGroup().addTo(map);
    const sorted=new Map<string,Point[]>();
    for(const p of points){
      const id=p.lat+','+p.lon;
      if(!sorted.has(id))sorted.set(id,[]);
      sorted.get(id)!.push(p);
    }
    let selected:L.CircleMarker|undefined;
    sorted.forEach(group=>{
      const p=group[0];
      const marker=L.circleMarker(coords(p),{radius:group.some(h=>h.partner)?7:5,color:'#774501',
        weight:1.4,fillColor:'#ffc427',fillOpacity:1}).addTo(layer);
      marker.bindPopup(()=>{
        const box=document.createElement('div');
        for(const h of group){
          const title=document.createElement('strong');title.textContent=h.name;
          const text=document.createElement('p');
          text.textContent=[h.address,h.partner?'SehatSlot listing':'Directory only · Confirm before visiting'].filter(Boolean).join(' · ');
          box.append(title,text);
        }
        return box;
      },{maxHeight:155,maxWidth:230});
      if(group.some(h=>h.id===focus?.id))selected=marker;
    });
    let show:(()=>void)|undefined;
    const delay=setTimeout(()=>{
      map.stop();
      const animate=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const view=(target:L.LatLngExpression,z:number)=>{
        if(animate)map.flyTo(target,z,{duration:.65});else map.setView(target,z,{animate:false});
      };
      if(focus&&selected){
        show=()=>selected?.openPopup();
        map.once('moveend',show);
        view(coords(focus),16);
        if(!animate)show();
      }else if(area)view(coords(area),13.75);
      else if(points.length===1)view(coords(points[0]),16);
      else if(search.trim()&&points.length){
        const box=L.latLngBounds(points.map(coords));
        view(box.getCenter(),Math.min(15,map.getBoundsZoom(box,false,L.point(44,44))));
      }else view(centre,Math.max(11,map.getMinZoom()));
    },220);
    return ()=>{clearTimeout(delay);if(mapRef.current!==map)return;if(show)map.off("moveend",show);map.stop();layer.remove()};
  },[points,area,focus,search,reset]);
  useEffect(()=>{setFocus(null);setLimit(40)},[search,type,reset]);
  return <section className="card overflow-hidden">
    <div ref={ref} role="region" aria-label="Karachi hospitals and clinics" className="relative z-0 w-full" style={{height:directory?'clamp(290px, 51dvh, 480px)':height}}/>
    <div className="space-y-2 px-4 py-3 text-sm text-ink-700">
      <div aria-live="polite" className="flex flex-wrap items-center gap-2">
        <span className="h-3 w-3 rounded-full border border-amber-800 bg-amber-400"/>
        {pending?'Loading locations…':points.length?points.length+' facilities'+(area?' within 3 km of '+area.name:' in Karachi'):'No matching locations'}
        {missing>0&&<span>{missing} listing(s) without Karachi coordinates</span>}
      </div>
      {tileError&&<p role="alert">Map tiles unavailable. Check your connection or use the list below.</p>}
      {failed&&<button className="btn-secondary" onClick={()=>setRetry(r=>r+1)}>Retry directory</button>}
      {directory&&<>
        <p className="text-xs">Public map entries are not confirmed booking partners. Verify the address before visiting.</p>
        <p className="text-xs">© OpenStreetMap contributors · <a className="underline" href="https://www.openstreetmap.org/copyright">ODbL</a> · <a className="underline" href="/karachi-directory.json" download>Directory data</a></p>
        {(search.trim()||tileError)&&<div className="max-h-52 divide-y overflow-auto">{points.slice(0,limit).map(p=>
          <button key={p.id} type="button" className="block w-full py-3 text-left" onClick={()=>{setFocus({...p});ref.current?.scrollIntoView({block:'nearest'})}}>
            <strong>{p.name}</strong><span className="block text-xs">{p.address||p.kind} · {p.partner?'SehatSlot':'Directory only'}</span>
          </button>)}{points.length>limit&&<button className="btn-secondary" onClick={()=>setLimit(n=>n+40)}>More results</button>}</div>}
      </>}
    </div>
  </section>;
}
export function HospitalMapLink({ h }: { h: MapPin }) {
  if (h.latitude == null || h.longitude == null) return null;
  return (
    <a
      className="text-xs font-semibold text-sehat-700 hover:underline"
      href={`https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=16/${h.latitude}/${h.longitude}`}
      target="_blank" rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      View on map
    </a>
  );
}
