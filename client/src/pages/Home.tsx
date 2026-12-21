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
  const best = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?sort=experience&limit=3'));
  const surgeons = useLoad(() => api.get<{ doctors: DoctorSummary[] }>('/public/doctors?surgeon=true&limit=3'));
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    nav(`/doctors${term.trim() ? `?search=${encodeURIComponent(term.trim())}` : ''}`);
  };

  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-br from-sehat-700 via-sehat-600 to-sehat-500 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-sehat-300/20 blur-3xl" />
        <Container className="relative grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-2">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium backdrop-blur"><ShieldCheck className="h-4 w-4" /> Private hospitals & clinics · Karachi</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">{config?.content.heroTitle || 'Book your hospital token online.'}</h1>
            <p className="mt-5 max-w-xl text-lg text-sehat-50/90">{config?.content.heroSubtitle}</p>
            <form onSubmit={submit} className="mt-8 flex max-w-xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row">
              <div className="flex flex-1 items-center gap-2 px-3">
                <Search className="h-5 w-5 text-ink-300" />
                <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Doctor name or specialization" aria-label="Search doctors" className="w-full bg-transparent py-3 text-ink-900 placeholder:text-ink-300 focus:outline-none" />
              </div>
              <button className="btn-primary !rounded-xl !py-3">Find doctors</button>
            </form>
          </div>
          <div className="hidden justify-center lg:flex">
            <div className="w-full max-w-sm rotate-2 rounded-3xl bg-white p-6 text-ink-900 shadow-2xl">
              <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sehat-100 text-sehat-700"><Stethoscope className="h-5 w-5" /></div>
                <div><div className="text-xs text-ink-500">Appointment token</div><div className="font-display font-bold">ST-YYYYMMDD-000123</div></div>
              </div>
              <div className="py-5 text-center">
                <div className="text-xs font-semibold uppercase tracking-widest text-ink-500">Verification code</div>
                <div className="font-mono text-2xl font-extrabold tracking-wider">K7M2P-9XQ4R</div>
                <QrCode className="mx-auto mt-3 h-36 w-36 text-ink-900" strokeWidth={1.25} aria-hidden />
              </div>
              <div className="rounded-xl bg-sehat-50 px-4 py-2.5 text-center text-sm font-medium text-sehat-800">Sample token · yours appears after payment is verified</div>
            </div>
          </div>
        </Container>
      </section>

      <Container className="pb-16 pt-20 sm:py-16">
        <h2 className="text-center text-3xl font-extrabold">How SehatSlot works</h2>
        <p className="mx-auto mt-2 max-w-[15rem] text-center text-ink-500 sm:max-w-xl">From search to reception desk in four simple steps.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.title} className="card p-6">
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sehat-50 text-sehat-600"><s.icon className="h-6 w-6" /></div>
                <span className="font-display text-4xl font-extrabold text-gray-100">0{i + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{s.text}</p>
            </div>
          ))}
        </div>
      </Container>

      <Container className="py-6">
        <SectionHead title="Best doctors" to="/doctors" />
        {best.loading ? <Spinner /> : best.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">{best.data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <div className="card"><Empty icon={<Stethoscope className="h-8 w-8" />} title="Doctors are being verified" hint="Verified doctors appear here as soon as they are approved." /></div>}
      </Container>

      <Container className="py-10">
        <SectionHead title="Best surgeons" to="/doctors?surgeon=true" />
        {surgeons.loading ? <Spinner /> : surgeons.data?.doctors.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">{surgeons.data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
        ) : <div className="card"><Empty title="No surgeons listed yet" hint="Doctors who are surgeons appear here once verified." /></div>}
      </Container>

      <Container className="py-10">
        <SectionHead title="Hospitals" to="/hospitals" />
        {hospitals.loading ? <Spinner /> : hospitals.data?.hospitals.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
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
        <div className="flex flex-col items-center gap-5 rounded-3xl bg-ink-900 px-6 py-12 text-center text-white sm:px-12">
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
    <div className="mb-5 flex items-end justify-between">
      <h2 className="text-2xl font-extrabold sm:text-3xl">{title}</h2>
      <Link to={to} className="flex items-center gap-1 text-sm font-semibold text-sehat-700 hover:underline">View all <ArrowRight className="h-4 w-4" /></Link>
    </div>
  );
}
