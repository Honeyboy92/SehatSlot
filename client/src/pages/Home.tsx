import { fmtTime, rs, karachiDate } from '../lib/format';
const specialties = [
  ['Cardiology','anatomical_heart',/cardio|heart/i,'Heart rhythm and blood pressure.'],
  ['Dentistry','tooth',/dent/i,'Tooth pain and gum care.'],
  ['Neurology','brain',/neuro/i,'Migraines and nerve problems.'],
  ['Eye care','eye',/ophthalm|eye/i,'Vision checks and cataracts.'],
  ['Orthopedics','bone',/ortho/i,'Joint pain and fractures.'],
  ['Pulmonology','lungs',/pulmon|respiratory/i,'Asthma and breathing problems.']
] as const;
import type { SlotInfo } from '../components/SlotPicker';
import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CalendarCheck, CreditCard, QrCode, Search, ShieldCheck, Stethoscope } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge } from '../components/DoctorCard';
import { Empty, Spinner, useLoad } from '../components/ui';

const steps = [
  { icon: Search, title: 'Find your doctor', text: 'Search by name, specialization or hospital across private hospitals and clinics.' },
  { icon: CalendarCheck, title: 'Pick a time', text: 'See real doctor availability and choose an open slot that suits you.' },
  { icon: CreditCard, title: 'Pay & upload proof', text: 'Pay with JazzCash, EasyPaisa, NayaPay or bank transfer and upload the screenshot.' },
  { icon: QrCode, title: 'Get your QR token', text: 'Once verified, your token and QR code appear in your dashboard. Show it at reception.' },
];

export default function Home() {
  const { config } = useAuth();
  const nav = useNavigate();
  const [specialty,setSpecialty]=useState('');
  const [visit,setVisit]=useState(()=>karachiDate());
  const [term, setTerm] = useState('');
  const specs=useLoad(()=>api.get<{specializations:string[]}>('/public/specializations'));
  const best = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?sort=experience&limit=2'));
  const surgeons = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?surgeon=true&limit=4'));
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'));

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const params = new URLSearchParams();
    if (term.trim()) params.set('search',term.trim());
    for(const key of ['hospitalId','location']) if(fields.get(key)) params.set(key,String(fields.get(key)));
    nav('/doctors?' + params);
  };

  return (
    <>
      <section className="intro">
        <Container className="intro-layout">
          <div className="care-intro">
            <span className="care-kicker"><ShieldCheck size={16}/> Private clinics and hospitals</span>
            <h1 className="mt-4 hero-title">{config?.content.heroTitle || 'Find a doctor in Karachi'}</h1>
            <p className="mt-4 max-w-xl leading-relaxed">{config?.content.heroSubtitle || 'Compare fees, see available times and book your visit before you leave home.'}</p>
            <form onSubmit={submit} className="hero-search mt-6 grid max-w-xl gap-2 p-3">
              <div className="flex flex-1 items-center gap-2 px-3">
                <Search className="h-5 w-5 text-ink-300" />
                <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Doctor or specialty" aria-label="Search doctors" className="w-full bg-transparent py-3 text-ink-900 placeholder:text-ink-500 focus:outline-none" />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input name="location" className="input" placeholder="Area in Karachi" aria-label="Area in Karachi"/>
                <select name="hospitalId" className="input min-w-0" aria-label="Hospital or clinic">
                  <option value="">All hospitals and clinics</option>
                  {hospitals.data?.hospitals.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <button className="btn-primary">Find doctors</button>
            </form>
          </div>
          <div className="care-portrait">
            <img src="/clinic-team.jpg" width="1536" height="1024" fetchPriority="high" alt="Illustrative portrait of a doctor and nurse in a clinic" />
            <a href="#visit-date"><CalendarCheck size={19}/> Choose a visit date <ArrowRight size={17}/></a>
          </div>
          <div className="min-w-0" id="visit-date">
          <form className="visit-planner" aria-label="Find appointments by date" onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const params = new URLSearchParams({date: String(fields.get('date'))});
            if (fields.get('specialty')) params.set('specialization', String(fields.get('specialty')));
            nav('/doctors?' + params);
          }}>
            <h2><CalendarCheck aria-hidden="true" size={23}/> When can you visit?</h2>
            <fieldset>
              <legend className="sr-only">Visit date in Karachi</legend>
              <div className="visit-days">
                {Array.from({length:5}, (_, i) => {
                  const iso = karachiDate(i);
                  const date = new Date(iso + 'T12:00:00');
                  return <label key={iso}>
                    <input className="sr-only" type="radio" name="date" value={iso}
                      aria-label={date.toLocaleDateString('en-GB', {dateStyle:'full'})}
                      checked={visit===iso} onChange={()=>setVisit(iso)} required />
                    <span>{i ? date.toLocaleString('en-GB', {weekday:'short'}) : 'Today'}
                      <b>{date.getDate()}</b>{date.toLocaleString('en-GB', {month:'short'})}</span>
                  </label>;
                })}
              </div>
            </fieldset>
            <label className="block text-sm font-semibold">Specialty
              <select name="specialty" value={specialty} onChange={e=>setSpecialty(e.target.value)} className="input mt-1 w-full font-normal">
                <option value="">All specialties</option>
                {specs.data?.specializations.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            {specs.error && <button type="button" className="text-sm underline" onClick={specs.reload}>Retry loading specialties</button>}
            <button className="btn-primary w-full">Show available doctors <ArrowRight aria-hidden="true" size={17}/></button>
          </form>
          <SlotPreview key={visit+specialty} specialty={specialty} date={visit} hold={config?.policy?.holdMinutes ?? 30}/>
          </div>
        </Container>
      </section>
      <Container className="py-6">
        <nav className="care-actions" aria-label="Plan your visit">
          <Link to="/hospitals"><Building2/><span><strong>Karachi clinics</strong>Hospitals and live queues</span><ArrowRight/></Link>
          <Link to="/doctors?surgeon=true"><Stethoscope/><span><strong>Find a surgeon</strong>Compare fees and experience</span><ArrowRight/></Link>
        </nav>
        <section className="specialties" aria-label="Find care by specialty">
          <h2 className="text-2xl font-bold">Find care by specialty</h2>
          <p>Choose a specialty to see doctors in Karachi, compare fees and check available times.</p>
          <div>{specialties.map(([label,icon,pattern,description])=>{
            const exact=specs.data?.specializations?.find(name=>pattern.test(name))
            return <Link key={icon} to={'/doctors?'+(exact?'specialization='+encodeURIComponent(exact):'search='+encodeURIComponent(label))}>
              <strong>{label}</strong>
              <span>{description}</span>
              <small>Find doctors <ArrowRight size={16} aria-hidden="true"/></small>
            </Link>
          })}</div>
        </section>
        <SectionHead title="Featured doctors" to="/doctors" />
        {best.loading ? <Spinner /> : best.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">{best.data.doctors.slice(0,2).map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <div className="card"><Empty icon={<Stethoscope className="h-8 w-8" />} title="Doctors are being verified" hint="Verified doctors appear here as soon as they are approved." /></div>}
      </Container>

      <Container className="py-10">
        <section className="booking-guide mb-8">
          <h2 className="text-xl font-bold">How booking works</h2>
          <ol>{steps.map(({icon:Icon,title,text})=><li key={title}><Icon aria-hidden size={21}/><div><h3>{title}</h3><p className="mt-1 text-sm">{text}</p></div></li>)}</ol>
        </section>
        <SectionHead title="Surgeons" to="/doctors?surgeon=true" />
        {surgeons.loading ? <Spinner /> : surgeons.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">{surgeons.data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <div className="card"><Empty title="No surgeons listed yet" hint="Doctors who are surgeons appear here once verified." /></div>}
      </Container>

      <Container className="py-10">
        <SectionHead title="Hospitals" to="/hospitals" />
        {hospitals.loading ? <Spinner /> : hospitals.data?.hospitals.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">
            {hospitals.data.hospitals.slice(0, 6).map((h) => (
              <Link key={h.id} to={`/hospitals/${h.id}`} className="card clinic-tile flex min-w-0 gap-4 p-4 transition hover:shadow-lg">
                {h.image ? <img src={h.image} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" /> : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-sehat-50 text-sehat-600"><Building2 className="h-8 w-8" /></div>}
                <div className="min-w-0">
                  <h3 className="truncate font-bold">{h.name}</h3>
                  <p className="text-sm text-ink-500">{h.location}</p>
                  <div className="mt-2 flex items-center gap-2"><HospitalTypeBadge type={h.type} /><span className="text-xs text-ink-500">{h.doctorCount} doctors</span></div>
                </div>
              </Link>
            ))}
          </div>
        ) : <div className="card"><Empty icon={<Building2 className="h-8 w-8" />} title="Hospitals coming soon" hint="Hospitals added by the SehatSlot team appear here." /></div>}
      </Container>

      <Container className="py-10">
        <div className="flex flex-col items-center gap-5 rounded-xl bg-ink-900 px-6 py-12 text-center text-white sm:px-12">
          <h2 className="text-3xl font-extrabold">Save more with a subscription</h2>
          <p className="max-w-xl text-sehat-100">Bronze, Silver and Gold plans give you discounted appointment token pricing and extra benefits.</p>
          <Link to="/plans" className="btn-primary !bg-ink-paper !text-sehat-700 hover:!bg-sehat-50">View plans <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </Container>
    </>
  );
}

function SectionHead({ title, to }: { title: string; to: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-extrabold sm:text-3xl">{title}</h2>
      <Link to={to} className="flex items-center gap-1 text-sm font-semibold text-sehat-700 hover:underline">View all <ArrowRight className="h-4 w-4" /></Link>
    </div>
  );
}

function SlotPreview({date,hold,specialty}:{date:string;hold:number;specialty:string}){
  const result=useLoad(async()=>{
    const {doctors}=await api.get<{doctors:DoctorSummary[]}>('/public/doctors?date='+date+'&sort=earliest&specialization='+encodeURIComponent(specialty));
    const doctor=doctors[0];
    const clinic=doctor?.hospitals.find(h=>(doctor.availableOnDate?.byHospital?.[h.id]??0)>0);
    if(!doctor||!clinic)return null;
    const query=new URLSearchParams({hospitalId:String(clinic.id),date});
    const {slots}=await api.get<{slots:SlotInfo[]}>('/public/doctors/'+doctor.id+'/availability?'+query);
    return {doctor,clinic,query,slots:slots.filter(s=>s.available).slice(0,3)};
  },[date,specialty]);
  const item=result.data;
  return <section className="slot-preview" aria-label="Open appointments" aria-live="polite">
    {result.loading ? 'Checking open times...' : result.error ? <button onClick={result.reload} className="btn-secondary">Unable to load times. Retry</button> :
    !item?.slots.length ? 'No times to preview. Try a different date or specialty.' : <>
      <div className="flex flex-wrap justify-between gap-1 font-bold"><span>{item.doctor.fullName}</span><span>{rs(item.clinic.fee??item.doctor.consultationFee)}</span></div>
      <p>{item.doctor.specialization} at {item.clinic.name}</p>
      <div className="my-2 flex flex-wrap gap-2">{item.slots.map(s=><Link key={s.time} className="btn-secondary" to={'/book/'+item.doctor.id+'?'+item.query+'&time='+encodeURIComponent(s.time)}>{fmtTime(s.time)}</Link>)}</div>
      <p>After reservation, your time is held for {hold} minutes.</p>
    </>}
  </section>
}
