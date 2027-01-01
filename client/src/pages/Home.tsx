import ClinicScene from '../components/ClinicScene';
import {lazy,Suspense} from 'react';
const TiltedCard=lazy(()=>import('../components/TiltedCard'));
const specialties = [
  ['Cardiology','anatomical_heart',/cardio|heart/i,'Cardiologists assess heart rhythm, blood pressure and circulation.'],
  ['Dentistry','tooth',/dent/i,'Dentists treat tooth pain and gum problems and provide routine dental care.'],
  ['Neurology','brain',/neuro/i,'Neurologists investigate recurring headaches, migraines and nerve problems.'],
  ['Eye care','eye',/ophthalm|eye/i,'Eye specialists check your vision and treat irritation and cataracts.'],
  ['Orthopedics','bone',/ortho/i,'Orthopedic doctors help with joint pain, fractures and sports injuries.'],
  ['Pulmonology','lungs',/pulmon|respiratory/i,'Lung specialists assess persistent coughs, asthma and breathing difficulties.']
] as const;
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
  const [term, setTerm] = useState('');
  const specs=useLoad(()=>api.get<{specializations:string[]}>('/public/specializations'));
  const best = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?sort=experience&limit=2'));
  const surgeons = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?surgeon=true&limit=4'));
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    nav(`/doctors${term.trim() ? `?search=${encodeURIComponent(term.trim())}` : ''}`);
  };

  return (
    <>
      <section className="intro">
        <Container className="intro-layout">
          <div>
            <span className="inline-flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={18}/> Karachi · Private clinics and hospitals</span>
            <h1 className="mt-6">{config?.content.heroTitle || 'Find a doctor. Choose your time.'}</h1>
            <p className="mt-4 max-w-xl leading-relaxed">{config?.content.heroSubtitle || 'Search Karachi clinics, compare consultation fees and choose an available time.'}</p>
            <form onSubmit={submit} className="mt-8 flex max-w-xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row">
              <div className="flex flex-1 items-center gap-2 px-3">
                <Search className="h-5 w-5 text-ink-300" />
                <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Doctor or specialty" aria-label="Search doctors" className="w-full bg-transparent py-3 text-ink-900 placeholder:text-ink-500 focus:outline-none" />
              </div>
              <button className="btn-primary !rounded-xl !py-3">Find doctors</button>
            </form>
          </div>
          <ClinicScene slides={specialties.map(([label,icon,pattern])=>{
            const match=specs.data?.specializations?.find(name=>pattern.test(name))
            return {label,icon,url:'/doctors?'+(match?'specialization='+encodeURIComponent(match):'search='+encodeURIComponent(label))}
          })} />
        </Container>
      </section>
      <Container className="py-6">
        <nav className="care-actions" aria-label="Plan your visit">
          <Link to="/hospitals"><Building2/><span><strong>Explore Karachi clinics</strong>Find hospitals and check live queues</span><ArrowRight/></Link>
          <Link to="/doctors?surgeon=true"><Stethoscope/><span><strong>Find a surgeon</strong>Compare experience and consultation fees</span><ArrowRight/></Link>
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
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">{best.data.doctors.slice(0,2).map((d) => <Suspense key={d.id} fallback={<DoctorCard d={d}/>}><TiltedCard className="care-tilt" containerWidth="100%" imageWidth="100%" containerHeight="auto" imageHeight="auto" intro={false} rotateAmplitude={4} scaleOnHover={1} glare={0} shadow={0} radius={10} showTooltip={false}><DoctorCard d={d}/></TiltedCard></Suspense>)}</div>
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
              <Link key={h.id} to={`/hospitals/${h.id}`} className="card flex min-w-0 gap-4 p-4 transition hover:shadow-lg">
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
          <p className="max-w-xl text-gray-300">Bronze, Silver and Gold plans give you discounted appointment token pricing and extra benefits.</p>
          <Link to="/plans" className="btn-primary !bg-white !text-sehat-700 hover:!bg-sehat-50">View plans <ArrowRight className="h-4 w-4" /></Link>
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
