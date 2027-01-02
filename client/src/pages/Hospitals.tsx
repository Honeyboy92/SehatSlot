import { useEffect, useMemo, useState } from 'react';
import { inKarachi, metres, nearbySearch, type Position } from '../lib/nearby';
import { Link, useParams } from 'react-router-dom';
import { Building2, MapPin, Phone, Radio, Search } from 'lucide-react';
import { api } from '../lib/api';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge } from '../components/DoctorCard';
import { Alert, Empty, PageHeader, Select, Spinner, useLoad } from '../components/ui';
import { rs } from '../lib/format';
import { HospitalMapLink, KarachiMap } from '../components/KarachiMap';
import { ListingFeedback } from '../components/ListingFeedback';

export function Hospitals({mapOnly=false}:{mapOnly?:boolean}) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [reset,setReset]=useState(0);
  const {near,kind,term}=nearbySearch(search);
  const [origin,setOrigin]=useState<Position>();
  const [notice,setNotice]=useState('');
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    setOrigin(undefined);
    setNotice('');
    if(!near)return;
    if(!navigator.geolocation){setNotice('Location unavailable. Search by area instead.');return}
    let active=true;
    setNotice('Finding your location…');
    const timer=setTimeout(()=>navigator.geolocation.getCurrentPosition(({coords})=>{
      if(!active)return;
      const p={lat:coords.latitude,lon:coords.longitude};
      if(!inKarachi(p)){setNotice('This map covers Karachi only. Search by area instead.');return}
      setOrigin(p);
      setNotice('Showing places within 3 km of you, nearest first.');
    },e=>{
      if(active)setNotice(e.code===1?'Location blocked. Allow location in site settings or search by area.':'Could not locate you. Try again or search by area.');
    },{timeout:9000,maximumAge:60000}),250);
    return ()=>{active=false;clearTimeout(timer)};
  },[near,attempt]);
  const filter=type||kind;
  const { data:source, loading, error, reload } = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'), []);
  const all = useMemo(()=>source?.hospitals || [],[source]);
  const data = useMemo(()=>{
    const distance=(h:any)=>origin ? metres(origin,{lat:Number(h.latitude),lon:Number(h.longitude)}) : Infinity;
    const hospitals=all.filter(h=>
      (!filter || (filter==='hospital'?h.type!=='clinic':h.type===filter)) &&
      [h.name,h.location,h.address].join(' ').toLowerCase().includes(term.toLowerCase()) &&
      (!origin || distance(h)<=3000));
    if(origin)hospitals.sort((a,b)=>distance(a)-distance(b));
    return {hospitals};
  },[all,term,filter,origin]);

  return (
    <Container className="py-4">
      {!mapOnly&&<PageHeader title="Karachi hospitals & clinics" subtitle="Search the city map by area or facility. SehatSlot listings appear below." />}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="relative col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
          <input className="input !pl-9" placeholder="Clinic, area or near me" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search hospitals" />
        </div>
        <Select aria-label="Hospital type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Hospitals & clinics</option>
          <option value="private">Private hospitals</option>
          {all.some(h=>h.type==='government') && <option value="government">Government hospitals</option>}
          <option value="clinic">Clinics</option>
        </Select>
        <button type="button" className="btn-secondary" onClick={()=>{setSearch('');setType('');setReset(n=>n+1)}}>Reset map</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" className={near?'btn-primary':'btn-secondary'} aria-pressed={near} onClick={()=>near?retry(n=>n+1):setSearch('Near me')}><MapPin size={16}/>{near&&!origin?'Retry location':'Near me'}</button>
        <span role="status" className="self-center text-sm">{notice}</span>
        {[...new Set<string>(all.map(h=>h.location?.trim()).filter(Boolean))].slice(0,6).map(area=>
          <button key={area} aria-pressed={search===area} className={search===area?'btn-primary':'btn-secondary'} onClick={()=>setSearch(search===area?'':area)}>{area}</button>)}
      </div>
      <div className="mb-4"><KarachiMap hospitals={all} type={filter} search={term} origin={origin} reset={reset} directory /></div>
      {!mapOnly&&<><h2 className="mb-3 font-bold text-ink-900">SehatSlot listings</h2>
      {loading || error ? <ListingFeedback label="hospital listings" loading={loading} retry={reload}/> : data!.hospitals.length === 0 ? (
        <div className="card"><Empty icon={<Building2 className="h-8 w-8" />} title="No matching SehatSlot listings" hint="Try another area or reset the map." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {data!.hospitals.map((h) => (
            <article key={h.id} className="relative card hospital-summary group overflow-hidden">
              {h.image ? <img src={h.image} alt={h.name} className="h-40 w-full object-cover" /> : <div className="flex h-40 items-center justify-center bg-gradient-to-br from-sehat-50 to-sehat-100 text-sehat-500"><Building2 className="h-12 w-12" /></div>}
              <div className="p-5">
                <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold group-hover:text-sehat-700"><Link className="after:absolute after:inset-0" to={`/hospitals/${h.id}`}>{h.name}</Link></h3><HospitalTypeBadge type={h.type} /></div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-500"><MapPin className="h-4 w-4" /> {h.location}</p>
                <p className="mt-3 text-sm font-medium text-sehat-700">{h.doctorCount} doctor{h.doctorCount === 1 ? '' : 's'} available</p>
                {h.minFee != null && <p className="text-xs text-ink-500">Consultation from {rs(h.minFee)}{h.maxFee > h.minFee ? ` to ${rs(h.maxFee)}` : ''}</p>}
                <div className="mt-2"><HospitalMapLink h={h} /></div>
              </div>
            </article>
          ))}
        </div>
      )}</>}
      {mapOnly && error && <Alert>SehatSlot listings unavailable. Showing public map data.</Alert>}
    </Container>
  );
}

export function HospitalDetails() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(() => api.get<{ hospital: any; doctors: DoctorSummary[] }>(`/public/hospitals/${id}`), [id]);
  if (loading) return <Container className="py-10"><Spinner /></Container>;
  if (error || !data) return <Container className="py-10"><Alert>{error || 'Hospital not found'}</Alert></Container>;
  const h = data.hospital;
  return (
    <Container className="py-10">
      <div className="card overflow-hidden">
        {h.image ? <img src={h.image} alt={h.name} className="h-56 w-full object-cover sm:h-72" /> : <div className="flex h-40 items-center justify-center bg-gradient-to-br from-sehat-50 to-sehat-100 text-sehat-500"><Building2 className="h-14 w-14" /></div>}
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-extrabold">{h.name}</h1><HospitalTypeBadge type={h.type} /></div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-700">
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-sehat-500" /> {[h.address, h.location].filter(Boolean).join(', ')}</span>
            {h.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-sehat-500" /> {h.phone}</span>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to={`/hospitals/${h.id}/queue`} className="btn-secondary"><Radio className="h-4 w-4" /> Live queue board</Link>
            <HospitalMapLink h={h} />
          </div>
          {h.details && <p className="mt-4 max-w-3xl whitespace-pre-line leading-relaxed text-ink-700">{h.details}</p>}
        </div>
      </div>
      {h.latitude != null && h.longitude != null && <div className="mt-6"><KarachiMap hospitals={[h]} height={260} /></div>}
      <h2 className="mb-5 mt-10 text-2xl font-extrabold">Doctors at this hospital</h2>
      {data.doctors.length === 0 ? <div className="card"><Empty title="No verified doctors yet" hint="Doctors appear here once they are verified and linked to this hospital." /></div> : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
      )}
    </Container>
  );
}
