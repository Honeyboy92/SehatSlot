import { specialties } from '../lib/specialties';
import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CalendarCheck, CreditCard, QrCode, Search, ShieldCheck, Stethoscope } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge } from '../components/DoctorCard';
import { useLoad } from '../components/ui';
import { ListingFeedback, NoListings } from '../components/ListingFeedback';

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
      <section className="relative overflow-hidden bg-gradient-to-br from-sehat-700 via-sehat-600 to-sehat-500 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-sehat-300/20 blur-3xl" />
        <Container className="relative grid items-center gap-10 py-10 lg:py-16 md:grid-cols-2">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium backdrop-blur"><ShieldCheck className="h-4 w-4" /> Private hospitals & clinics · Karachi</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">{config?.content.heroTitle || 'Book your hospital token online.'}</h1>
            <p className="mt-5 max-w-xl text-lg text-white">{config?.content.heroSubtitle || 'Compare fees, see available times and book your visit before you leave home.'}</p>
            <form role="search" aria-label="Find a doctor" onSubmit={submit} className="hero-search rounded-2xl bg-white text-ink-900 shadow-xl mt-6 grid max-w-xl gap-3 p-4">
              <label>Doctor or specialty
                <span className="relative block">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                  <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name or specialty" className="input !pl-9" />
                </span>
              </label>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                <label>Area in Karachi<input name="location" className="input" placeholder="e.g. Clifton"/></label>
                <label>Hospital or clinic<select name="hospitalId" className="input min-w-0" disabled={hospitals.loading || !!hospitals.error}>
                  <option value="">{hospitals.loading?'Loading…':hospitals.error?'Unavailable':'All hospitals and clinics'}</option>
                  {hospitals.data?.hospitals.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
                </select></label>
              </div>
              {!hospitals.loading && hospitals.error && <button type="button" className="btn-secondary" onClick={hospitals.reload}>Retry hospital list</button>}
              <button className="btn-primary">Find doctors</button>
            </form>
          </div>
          <div className="flex justify-center">
            <div className="w-full max-w-sm rotate-2 rounded-3xl bg-white p-4 sm:p-6 text-ink-900 shadow-2xl">
              <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sehat-100 text-sehat-700"><Stethoscope className="h-5 w-5" /></div>
                <div><div className="text-xs text-ink-500">Appointment token</div><div className="font-display font-bold">ST-YYYYMMDD-000123</div></div>
              </div>
              <div className="py-5 text-center">
                <div className="text-xs font-semibold uppercase tracking-widest text-ink-500">Verification code</div>
                <div className="font-mono text-2xl font-extrabold tracking-wider">K7M2P-9XQ4R</div>
                <QrCode className="mx-auto mt-3 h-24 w-24 sm:h-36 sm:w-36 text-ink-900" strokeWidth={1.25} aria-hidden />
              </div>
              <div className="rounded-xl bg-sehat-50 px-4 py-2.5 text-center text-sm font-medium text-sehat-800">Sample token · yours appears after payment is verified</div>
            </div>
          </div>
        </Container>
      </section>
      <Container className="py-6">
        <nav className="care-actions" aria-label="Plan your visit">
          <Link to="/hospitals"><img src="/care/clinic.jpg" alt="" width="600" height="340" loading="lazy"/><span><strong>Karachi clinics</strong>Hospitals and live queues</span><ArrowRight/></Link>
          <Link to="/doctors?surgeon=true"><img src="/care/surgery.jpg" alt="" width="600" height="340" loading="lazy"/><span><strong>Find a surgeon</strong>Compare fees and experience</span><ArrowRight/></Link>
        </nav>
        <section className="specialties" aria-label="Find care by specialty">
          <h2 className="text-2xl font-bold">Find care by specialty</h2>
          <p>Choose a specialty to see doctors in Karachi, compare fees and check available times.</p>
          <div>{specialties.map(([label,icon,pattern,description])=>{
            const exact=specs.data?.specializations?.find(name=>pattern.test(name))
            return <Link key={icon} to={'/doctors?'+(exact?'specialization='+encodeURIComponent(exact):'search='+encodeURIComponent(label))}>
              <img src={`/care/${icon}.jpg`} alt="" width="600" height="340" loading="lazy" decoding="async"/>
              <strong>{label}</strong>
              <span>{description}</span>
              <small>Find doctors <ArrowRight size={16} aria-hidden="true"/></small>
            </Link>
          })}</div>
        </section>
        <SectionHead title="Featured doctors" to="/doctors" />
        {best.loading || best.error ? <ListingFeedback label="featured doctors" loading={best.loading} retry={best.reload} count={2}/> : best.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">{best.data.doctors.slice(0,2).map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <NoListings label="featured doctors" to="/hospitals" action="Explore the clinic map"/>}
      </Container>

      <Container className="py-10">
        <section className="booking-guide mb-8">
          <h2 className="text-xl font-bold">How booking works</h2>
          <ol>{steps.map(({icon:Icon,title,text})=><li key={title}><Icon aria-hidden size={21}/><div><h3>{title}</h3><p className="mt-1 text-sm">{text}</p></div></li>)}</ol>
        </section>
        <SectionHead title="Surgeons" to="/doctors?surgeon=true" />
        {surgeons.loading || surgeons.error ? <ListingFeedback label="surgeons" loading={surgeons.loading} retry={surgeons.reload}/> : surgeons.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">{surgeons.data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <NoListings label="surgeons" to="/doctors" action="Browse all doctors"/>}
      </Container>

      <Container className="py-10">
        <SectionHead title="Hospitals" to="/hospitals" />
        {hospitals.loading || hospitals.error ? <ListingFeedback label="hospitals" loading={hospitals.loading} retry={hospitals.reload}/> : hospitals.data?.hospitals.length ? (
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
        ) : <NoListings label="partner hospitals" to="/hospitals" action="Explore the clinic map"/>}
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
