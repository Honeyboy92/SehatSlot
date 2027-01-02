import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { directionsUrl, metres, type Position } from '../lib/nearby';
import { Navigation } from 'lucide-react';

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

export function KarachiMap({hospitals,height=360,search='',type='',directory=false,reset=0,origin}:{
  hospitals:MapPin[];height?:number;search?:string;type?:string;directory?:boolean;reset?:number;origin?:Position;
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
      if(!ac.signal.aborted)setSource({points:d.points.filter(p=>valid(p)&&p.name?.trim()),areas:d.areas.filter(valid)});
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
    const area=!origin&&q.length>=3 ? source.areas.find(a=>key(a.name)===term) ??
      source.areas.find(a=>key(a.name).startsWith(term)) : undefined;
    const matches=(p:Point)=>key(p.name+' '+p.address).includes(q) || key(p.name+' '+p.address).includes(term);
    const all=partners.filter(p=>!type||type===p.kind||hospitals.some(h=>'s'+h.id===p.id&&h.type===type));
    const names=new Set(partners.map(p=>key(p.name)));
    for(const p of source.points){
      if(type&&p.kind!==type)continue;
      if(names.has(key(p.name))&&partners.some(h=>key(h.name)===key(p.name)&&metres(p,h)<100))continue;
      all.push(p);
    }
    const points=origin ? all.filter(p=>metres(p,origin)<=3000&&matches(p)).sort((a,b)=>metres(a,origin)-metres(b,origin))
      : area ? all.filter(p=>L.latLng(coords(p)).distanceTo(coords(area))<=3000)
      .sort((a,b)=>L.latLng(coords(a)).distanceTo(coords(area))-L.latLng(coords(b)).distanceTo(coords(area)))
      : all.filter(matches);
    return {points,area,missing:hospitals.length-partners.length};
  },[source,hospitals,search,type,origin]);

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
    if(origin)L.circleMarker([origin.lat,origin.lon],{radius:9,color:'white',weight:3,fillColor:'#1267cc',fillOpacity:1}).bindTooltip('Your location').addTo(layer);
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
        const url=directionsUrl(p);
        if(url){
          const link=document.createElement('a');
          link.href=url;link.target='_blank';link.rel='noopener noreferrer';
          link.className='map-directions';
          link.textContent='Directions in Google Maps ↗';
          box.append(link);
        }
        return box;
      },{maxHeight:200,maxWidth:230});
      if(group.some(h=>h.id===focus?.id))selected=marker;
    });
    // Keep names readable at city zoom without mounting a label for every pin.
    const labels=L.layerGroup().addTo(layer);
    const drawNames=()=>{
      labels.clearLayers();
      const size=map.getSize();
      const occupied:L.Bounds[]=[];
      const visible=map.getBounds();
      sorted.forEach(([p])=>{
        if(!visible.contains(coords(p)))return;
        const pt=map.latLngToContainerPoint(coords(p));
        const width=Math.min(154,Math.floor(size.x/2)-22,Math.max(55,p.name.length*7+14));
        if(width<45)return;
        for(const side of [1,-1]){
          const x=side===1?pt.x+10:pt.x-width-10;
          const box=L.bounds([x-3,pt.y-21],[x+width+3,pt.y+21]);
          if(x<8||x+width>size.x-8||pt.y<21||pt.y>size.y-32||occupied.some(b=>b.intersects(box)))continue;
          occupied.push(box);
          const name=document.createElement('span');
          name.textContent=p.name;
          const icon=L.divIcon({html:name,className:'facility-label',iconSize:[width,38],iconAnchor:[pt.x-x,19]});
          L.marker(coords(p),{icon,interactive:false,keyboard:false}).addTo(labels);
          break;
        }
      });
    };
    map.on('moveend resize',drawNames);
    drawNames();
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
      }else if(origin)map.setView([origin.lat,origin.lon],14,{animate:false});
      else if(area)view(coords(area),13.75);
      else if(points.length===1)view(coords(points[0]),16);
      else if(search.trim()&&points.length){
        const box=L.latLngBounds(points.map(coords));
        view(box.getCenter(),Math.min(15,map.getBoundsZoom(box,false,L.point(44,44))));
      }else view(centre,Math.max(11,map.getMinZoom()));
    },origin?0:220);
    return ()=>{map.off('moveend resize',drawNames);clearTimeout(delay);if(mapRef.current!==map)return;if(show)map.off("moveend",show);map.stop();layer.remove()};
  },[points,area,focus,search,reset,origin]);
  useEffect(()=>{setFocus(null);setLimit(40)},[search,type,reset,origin]);
  return <section className="card overflow-hidden" style={{transform:'none'}}>
    <div ref={ref} role="region" aria-label="Karachi hospitals and clinics" className="relative z-0 w-full" style={{height:directory?'clamp(290px, 51dvh, 480px)':height}}/>
    <div className="space-y-2 px-4 py-3 text-sm text-ink-700">
      <div aria-live="polite" className="flex flex-wrap items-center gap-2">
        <span className="h-3 w-3 rounded-full border border-amber-800 bg-amber-400"/>
        {pending?'Loading locations…':points.length?points.length+' facilities'+(origin?' within 3 km of you':area?' within 3 km of '+area.name:' in Karachi'):'No matching locations'}
        {missing>0&&<span>{missing} listing(s) without Karachi coordinates</span>}
      </div>
      {tileError&&<p role="alert">Map tiles unavailable. Check your connection or use the list below.</p>}
      {failed&&<button className="btn-secondary" onClick={()=>setRetry(r=>r+1)}>Retry directory</button>}
      {directory&&<>
        <p className="text-xs">{origin?'Blue marks your location. ':''}Gold pins include public directory entries. Tap a pin to see its name and listing status. Confirm directory details before visiting.</p>
        <p className="text-xs">© OpenStreetMap contributors · <a className="underline" href="https://www.openstreetmap.org/copyright">ODbL</a> · <a className="underline" href="/karachi-directory.json" download>Directory data</a></p>
        {(origin||search.trim()||tileError)&&<div className="max-h-52 divide-y overflow-auto">{points.slice(0,limit).map(p=>
          <div key={p.id} className="flex flex-wrap items-center gap-2 py-2">
          <button type="button" className="min-w-0 flex-1 basis-40 break-words py-2 text-left" onClick={()=>{setFocus({...p});ref.current?.scrollIntoView({block:'nearest'})}}>
            <strong>{p.name}</strong><span className="block text-xs">{origin&&((metres(origin,p)/1000).toFixed(1)+' km · ')}{p.address||p.kind} · {p.partner?'SehatSlot':'Directory only'}</span>
          </button>
          <Directions point={p} name={p.name}/>
          </div>)}{points.length>limit&&<button className="btn-secondary" onClick={()=>setLimit(n=>n+40)}>More results</button>}</div>}
      </>}
    </div>
  </section>;
}
function Directions({point,name}:{point:Position;name:string}){
  const url=directionsUrl(point);
  if(!url)return null;
  return <a className="map-directions" href={url} target="_blank" rel="noopener noreferrer"
    aria-label={`Directions to ${name} in Google Maps`}><Navigation size={16} aria-hidden/>Directions</a>;
}
export function HospitalMapLink({ h }: { h: MapPin }) {
  if (h.latitude == null || h.longitude == null) return null;
  return (
    <div className="relative z-10 flex w-fit flex-wrap items-center gap-3">
    <Directions point={{lat:Number(h.latitude),lon:Number(h.longitude)}} name={h.name}/>
    <a
      className="text-xs font-semibold text-sehat-700 hover:underline"
      href={`https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=16/${h.latitude}/${h.longitude}`}
      target="_blank" rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      View on map
    </a>
    </div>
  );
}
