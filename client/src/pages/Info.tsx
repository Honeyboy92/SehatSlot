import { Snow } from '../components/Snow';
import { FormEvent, useRef, useState } from 'react';
import Privacy from './Privacy';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Clock, Heart, Mail, MapPin, X, ShieldCheck, Target, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { dashboardPath, useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { ContactLinks } from '../components/ContactLinks';
import { Alert, Avatar, Button, Field, Input, PageHeader, Spinner, Textarea, useLoad } from '../components/ui';
import { rs } from '../lib/format';

export function About() {
  const dialog=useRef<HTMLDialogElement>(null);
  const [panel,setPanel]=useState('');
  const { config } = useAuth();
  const photo = config?.content.founderPhoto;
  return (
    <>
      <section className="clinic-hero py-16 text-white sm:py-20">
        <Snow/>
        <Container>
          <h1 className="text-4xl font-extrabold sm:text-5xl">About SehatSlot</h1>
          <p className="mt-4 max-w-2xl text-lg text-white">Before you travel across Karachi, check where your doctor sees patients, what the visit costs and which times are open.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/doctors" className="btn-secondary">Find a doctor</Link>
            <Link to="/hospitals" className="inline-flex min-h-11 items-center rounded-lg border border-white px-4 font-semibold hover:underline">Explore the clinic map</Link>
          </div>
        </Container>
      </section>
      <Container className="grid gap-10 py-14 lg:grid-cols-5">
        <div className="space-y-8 lg:col-span-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Target className="h-6 w-6 text-sehat-600" /> Our mission</h2>
            <p className="mt-3 text-lg leading-relaxed text-ink-700">{config?.content.aboutMission || 'We help patients in Karachi plan a visit and give clinic teams a clearer way to manage appointments and queues.'}</p>
          </div>
          <div className="grid mission-tiles gap-4">
            {[
              { i: Clock, t: 'Less waiting', d: 'Secure a time with your doctor instead of queuing for hours.' },
              { i: ShieldCheck, t: 'Verified tokens', d: 'Every token has a QR and a one-time verification code.' },
              { i: Heart, t: 'For everyone', d: 'Private hospitals and clinics, in one place.' },
            ].map((x) => (
              <div key={x.t} className="photo-card card p-5">
                <x.i className="h-6 w-6 text-sehat-600" />
                <h3 className="mt-3 font-bold">{x.t}</h3>
                <p className="mt-1 text-sm text-ink-500">{x.d}</p>
              </div>
            ))}
          </div>
        </div>
        <aside className="lg:col-span-2" aria-labelledby="team-heading">
          <h2 id="team-heading" className="mb-4 text-2xl">Our team</h2>
          <div className="grid team-tiles gap-4">
            {[
              {name: 'Muhammad Muneeb', role: 'Founder', image: photo},
              {name: 'Syed Abdullah', role: 'Manager', image: null},
            ].map(({name, role, image}) => (
              <article key={name} data-role={role} className="photo-card card flex items-center gap-4 p-4">
                <div className="shrink-0">
                  {image ? <img src={image} alt="" className="h-16 w-16 rounded-full object-cover" /> : <Avatar name={name} size={64} />}
                </div>
                <div>
                  <h3 className="text-lg font-bold">{name}</h3>
                  <p className="mt-1 text-sm font-semibold text-sehat-700">{role}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-ink-500">Muhammad Muneeb founded SehatSlot to simplify hospital appointments and token management for people across Karachi.</p>
        </aside>
      </Container>
      <Container className="space-y-10">
        <section className="photo-card rounded-xl p-5 sm:p-8">
          <h2 className="text-2xl">From search to check-in</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Compare doctors','Search by name, specialty or area. Check the fee and schedule for the specific clinic you plan to visit.'],
              ['Choose a time','Select a date and an open slot. Check the doctor, location and total before reserving.'],
              ['Check payment status','Follow the payment instructions and upload proof. Your appointment stays pending until payment is verified.'],
              ['Show your token','Open your confirmed booking at reception. Show the QR code or give the receptionist your one-time code.'],
            ].map(([title,body],i)=><li key={title}><span className="font-bold text-sehat-700">0{i+1}</span><h3 className="my-2 text-lg">{title}</h3><p className="leading-relaxed text-ink-700">{body}</p></li>)}
          </ol>
        </section>
        <div className="grid gap-6 md:grid-cols-2">
          <section className="photo-card photo-stethoscope rounded-xl p-6">
            <h2 className="text-xl">For doctors and clinics</h2>
            <p className="my-4 leading-relaxed">Doctors can manage their schedules and review upcoming visits. Reception teams can check tokens, register walk-ins and manage the waiting queue.</p>
            <Link className="font-semibold text-sehat-700 underline" to="/contact">Ask about joining SehatSlot</Link>
          </section>
          <section className="photo-card rounded-xl p-6">
            <h2 className="text-xl">What the map shows</h2>
            <p className="my-4 leading-relaxed">The map includes public directory entries as well as SehatSlot partners. For directory-only clinics, confirm opening hours directly before travelling. Online booking is available where a doctor lists open slots.</p>
            <Link className="font-semibold text-sehat-700 underline" to="/hospitals">Find a nearby clinic</Link>
          </section>
        </div>
        <section className="max-w-3xl">
          <h2 className="mb-4 text-2xl">Before your visit</h2>
          {[
            ['Does a token guarantee the exact consultation time?', 'A confirmed token reserves a slot. Earlier consultations can run over. Check the live queue where available or ask reception for an update.'],
            ['What if my payment is still pending?', 'Check your booking status before paying again. If you already submitted proof, use your dashboard to contact support about that booking.'],
            ['Can I use the map without sharing my location?', 'Yes. Search for an area or clinic by name. You only need location access for features such as Near me.'],
          ].map(([question,answer])=><details key={question} className="border-b border-ink-100 py-4"><summary className="cursor-pointer font-semibold">{question}</summary><p className="mt-3 leading-relaxed text-ink-700">{answer}</p></details>)}
          <div className="mt-5 flex flex-wrap gap-3">
            {['Refund policy','Privacy policy','Contact support'].map(label=><button type="button" key={label} className="btn-secondary" aria-haspopup="dialog" onClick={()=>{
              setPanel(label);dialog.current?.showModal();dialog.current?.scrollTo(0,0);
            }}>{label}</button>)}
          </div>
          <dialog ref={dialog} className="info-dialog" aria-label={panel} onClose={()=>setPanel('')}>
            <div className="sticky top-0 z-10 flex justify-end bg-ink-paper px-3 py-1">
              <button className="btn-ghost" type="button" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={20}/></button>
            </div>
            {panel==='Privacy policy'?<Privacy/>:panel==='Refund policy'?<RefundPolicy/>:panel==='Contact support'?<Contact/>:null}
          </dialog>
        </section>
      </Container>
    </>
  );
}

export function Plans() {
  const { user } = useAuth();
  const { data, loading, error } = useLoad(() => api.get<{ plans: any[] }>('/public/plans'));
  const best = data?.plans.slice().sort((a,b)=>b.discountPercent-a.discountPercent)[0]?.name;
  return (
    <Container className="py-12">
      <div className="clinic-hero snow-heading text-center">
        <Snow/>
        <h1 className="text-4xl font-extrabold">Subscription plans</h1>
        <p className="mt-3 text-ink-500">Pay once, then enjoy discounted appointment token pricing on every booking for the length of your plan.</p>
      </div>
      {loading ? <Spinner /> : error ? <div className="mt-8"><Alert>{error}</Alert></div> : (
        <div className="mx-auto mt-10 grid tabular-nums plan-list max-w-5xl gap-4">
          {data!.plans.map((p) => (
            <div key={p.id} className={`card relative flex flex-col p-7 ${p.name === best ? 'recommended-plan ring-2 ring-sehat-500' : ''}`}>
              {p.name === best && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-sehat-600 px-3 py-1 text-xs font-bold text-white">Top discount</span>}
              <h2 className="text-xl font-bold">{p.name}</h2>
              <div className="mt-3"><span className="font-display text-4xl font-extrabold">{rs(p.price)}</span><span className="text-sm text-ink-500"> / {p.durationDays} days</span></div>
              <div className="mt-2 inline-block self-start rounded-full bg-sehat-50 px-3 py-1 text-sm font-bold text-sehat-700">{p.discountPercent}% off every token</div>
              <ul className="mt-5 flex-1 space-y-2.5">
                {p.benefits.map((b: string) => <li key={b} className="flex gap-2 text-sm text-ink-700"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sehat-600" /> {b}</li>)}
              </ul>
              <Link to={user?.role === 'patient' ? `/patient?tab=subscription&plan=${p.id}` : user ? dashboardPath(user.role) : '/register'} className={`mt-6 ${p.name === best ? 'btn-primary' : 'btn-secondary'}`}>
                {user?.role === 'patient' ? `Choose ${p.name}` : user ? 'Open dashboard' : 'Sign up to subscribe'}
              </Link>
            </div>
          ))}
        </div>
      )}
      <p className="mx-auto mt-8 max-w-2xl text-center text-xs text-ink-500">Subscriptions are activated after our accountant verifies your payment. Discounts apply automatically to new bookings. <Link className="underline" to="/refund-policy">Refund policy</Link></p>
    </Container>
  );
}

export function RefundPolicy() {
  const { config, user } = useAuth();
  return (
    <Container className="max-w-3xl py-12">
      <PageHeader title="Refund policy" subtitle="Full refund if the doctor or hospital cancels; half back if a paid token expires unused." />
      <div className="card space-y-6 p-7">
        <div className="flex items-center gap-4 rounded-2xl bg-sehat-50 p-5">
          <Wallet className="h-10 w-10 shrink-0 text-sehat-600" />
          <p className="text-lg font-semibold text-sehat-900">If your appointment token expires without the appointment being fulfilled, you are eligible for a <strong>{config?.refundPercent ?? 50}% refund</strong>.</p>
        </div>
        <ol className="list-decimal space-y-3 pl-5 text-ink-700">
          <li>Tokens expire {config?.tokenGraceMinutes ?? 60} minutes after your booked appointment time. A token that has been verified at the hospital is considered fulfilled and is not refundable.</li>
          <li>When a token expires unused, a refund request is created for you automatically. You do not need to apply.</li>
          <li>Refunds are processed within <strong>24 to 48 hours</strong> to the payment method used. You can track the status (pending, processed) in the Refunds tab of your patient dashboard.</li>
          <li><strong>Full 100% refund:</strong> if a doctor is absent or the hospital cancels your appointment, the booking is cancelled automatically, you are notified, and a full refund request is created for our Refund Team. This is separate from the {config?.refundPercent ?? 50}% expired-token rule.</li>
          <li>A refund is shown as <strong>Processed</strong> only after our team has sent the transfer and confirmed it in their statement. Before that you will see Requested, Approved or Payout sent. Add your JazzCash / EasyPaisa / bank account in the Refunds tab so we can pay you.</li>
          <li>Each appointment can be refunded only once. Your refund history is always available in your dashboard.</li>
          <li>Bookings you have not paid for can be cancelled at no cost from your dashboard, and their slot is released automatically.</li>
        </ol>
        <p className="text-sm text-ink-500">Questions about a refund? <Link to={user?.role === 'patient' ? '/patient?tab=support' : '/contact'} className="font-semibold text-sehat-700 underline">Contact us</Link>.</p>
      </div>
    </Container>
  );
}

export function Contact() {
  const { config, user } = useAuth();
  const [f, setF] = useState({ name: '', email: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api.post('/public/contact', f); setDone(true); setF({ name: '', email: '', message: '' }); }
    catch (x: any) { setErr(x.message); }
    finally { setBusy(false); }
  };
  const c = config?.content;
  return (
    <Container className="py-12">
      <PageHeader title="Contact us" subtitle="Questions about bookings, payments or refunds? We're here to help." />
      {user?.role === 'patient' && <div className="mb-6"><Alert kind="info">Logged in? File a complaint and follow up on your refund with replies from our team in <Link to="/patient?tab=support" className="font-semibold underline">your dashboard → Contact us</Link>.</Alert></div>}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
        <form onSubmit={submit} className="photo-card card space-y-4 p-6 lg:col-span-3">
          {done && <Alert kind="success">Thank you. Your message has been received and we will reply by email.</Alert>}
          {err && <Alert>{err}</Alert>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Your name"><Input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Email"><Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          </div>
          <Field label="Message" hint="At least 10 characters"><Textarea required minLength={10} maxLength={2000} rows={6} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
          <p className="text-sm text-ink-700">For general questions only. Keep medical records, payment proofs, passwords and one-time codes out of messages and social chats. <Link to="/privacy-policy" className="underline">Privacy policy</Link></p>
          <Button loading={busy}>Send message</Button>
        </form>
        <div className="photo-card photo-stethoscope card space-y-5 p-6 lg:col-span-2">
          <h2 className="text-lg font-bold">Reach us directly</h2>
          <ContactLinks/>
          {c?.contactEmail && <p className="flex items-center gap-3 text-sm"><Mail className="h-5 w-5 text-sehat-600" /> {c.contactEmail}</p>}
          {c?.contactAddress && <p className="flex items-center gap-3 text-sm"><MapPin className="h-5 w-5 text-sehat-600" /> {c.contactAddress}</p>}
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">In a medical emergency, call <strong>1122</strong> or go to the nearest emergency department. Do not wait for a message reply.</p>
        </div>
      </div>
    </Container>
  );
}

export function NotFound() {
  const nav = useNavigate();
  return (
    <Container className="py-24 text-center">
      <div className="font-display text-7xl font-extrabold text-sehat-200">404</div>
      <h1 className="mt-2 text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-ink-500">The page you are looking for does not exist or has moved.</p>
      <div className="mt-6 flex justify-center gap-3"><button onClick={() => nav(-1)} className="btn-secondary">Go back</button><Link to="/" className="btn-primary">Home</Link></div>
    </Container>
  );
}
