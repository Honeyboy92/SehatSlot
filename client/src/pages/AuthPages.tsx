import {startAuthentication} from '@simplewebauthn/browser';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Stethoscope, UserRound } from 'lucide-react';
import { api, toForm } from '../lib/api';
import { dashboardPath, useAuth } from '../lib/auth';
import { Alert, Button, Field as BaseField, Input } from '../components/ui';
import { Logo } from '../components/Layout';
import { useIsAppMode } from '../lib/appMode';

function Field({ label, hint, children }: {
  label: string;
  hint?: string;
  children: React.ReactElement<{ required?: boolean }>;
}) {
  const marker = children.props.required
    ? <span aria-hidden="true" className="auth-required">*</span>
    : <span className="auth-optional">Optional</span>;
  return <BaseField label={<>{label} {marker}</>} hint={hint}>{children}</BaseField>;
}

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const appMode = useIsAppMode();
  return (
    <div className={`flex items-center justify-center bg-gray-50 px-4 py-10 ${appMode ? 'min-h-full' : 'min-h-[calc(100vh-4rem)]'}`}>
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="card p-7">
          <h1 className="text-2xl font-extrabold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-ink-500">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

declare global { interface Window { google?: any } }

function GoogleButton({ clientId, onDone }: { clientId: string; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { refresh } = useAuth();
  const [err, setErr] = useState('');
  useEffect(() => {
    const init = () => {
      if (!window.google || !ref.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp: { credential: string }) => {
          try { await api.post('/auth/google', { credential: resp.credential }); await refresh(); onDone(); }
          catch (e: any) { setErr(e.message); }
        },
      });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 340, text: 'continue_with' });
    };
    if (window.google) return init();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = init;
    document.head.appendChild(s);
  }, [clientId, onDone, refresh]);
  return <div><div ref={ref} className="flex justify-center" />{err && <div className="mt-3"><Alert>{err}</Alert></div>}</div>;
}

export function Login() {
  const { user, refresh, config, loading } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const [mode,setMode]=useState<'login'|'mfa'|'recover'|'reset'>('login');
  const [code,setCode]=useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={loc.state?.from || dashboardPath(user.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if(mode==='recover'){
        await api.post('/auth/recover',{email});setMode('reset');setCode('');setPassword('');return;
      }
      if(mode==='reset'){
        await api.post('/auth/reset',{email,password,code});setPassword('');setMode('login');setCode('');return;
      }
      const r=await api.post('/auth/login', { email,password,code:code||undefined });
      if(r.emailCode){setMode('mfa');return}
      if(r.options){
        const assertion=await startAuthentication({optionsJSON:r.options});
        await api.post('/auth/login',{email,password,assertion,challenge:r.options.challenge});
      }
      await refresh();
    } catch (x: any) { setErr(x.message); } finally {setBusy(false)}
  };

  return (
    <Shell title="Welcome back" subtitle="Log in as a patient, doctor, receptionist, accountant, refund team or admin.">
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="Email"><Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode==='recover' && <p>For patient and doctor accounts. Staff should contact their authorized administrator.</p>}
        {(mode==='reset'||mode==='mfa') && <Field label="Email verification code" hint="If eligible, you’ll receive an 8-digit code valid for 5 minutes."><Input autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{8}" value={code} onChange={e=>setCode(e.target.value)}/></Field>}
        {mode!=='recover' && <Field label={mode==='reset'?'New password (12+ characters)':'Password'}><Input type="password" required autoComplete={mode==='reset'?'new-password':'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        <Button className="w-full" loading={busy}>{{login:'Log in',mfa:'Verify and log in',recover:'Request recovery code',reset:'Reset password'}[mode]}</Button>
        <button type="button" className="text-sm font-semibold text-sehat-700" onClick={()=>{setMode(mode==='login'?'recover':'login');setErr('');setCode('');setPassword('')}}>{mode==='login'?'Forgot password?':'Back to login'}</button>
      </form>
      {config?.googleClientId && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-ink-300"><span className="h-px flex-1 bg-gray-200" />PATIENTS<span className="h-px flex-1 bg-gray-200" /></div>
          <GoogleButton clientId={config.googleClientId} onDone={() => nav('/patient')} />
        </>
      )}
      <p className="mt-6 text-center text-sm text-ink-500">New to SehatSlot? <Link to="/register" className="font-semibold text-sehat-700 hover:underline">Create an account</Link></p>
    </Shell>
  );
}

export function Register() {
  const { user, refresh, config, loading } = useAuth();
  const nav = useNavigate();
  const [kind, setKind] = useState<'patient' | 'doctor'>('patient');
  const [f, setF] = useState<Record<string, string>>({});
  const [pic, setPic] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [doctorDone, setDoctorDone] = useState<{ message: string; code: string } | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');

  if (!loading && user && !doctorDone) return <Navigate to={dashboardPath(user.role)} replace />;
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.value });

  const finish = async (r: any) => {
    if (r.user) { await refresh(); nav('/patient'); }
    else setDoctorDone({ message: r.message, code: r.doctorCode });
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(''); setInfo('');
    try { finish(await api.post('/auth/register/verify', { email: pendingEmail, code })); }
    catch (x: any) { setErr(x.message); }
    finally { setBusy(false); }
  };

  const resend = async () => {
    setErr(''); setInfo('');
    try { await api.post('/auth/register/resend', { email: pendingEmail }); setInfo('A new code has been sent.'); }
    catch (x: any) { setErr(x.message); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if ((f.password || '').length < 12) return setErr('Password must be at least 12 characters');
    setBusy(true);
    try {
      const r: any = await api.post(kind === 'patient' ? '/auth/register/patient' : '/auth/register/doctor', toForm({ ...f, profilePicture: pic }));
      if (r.verificationRequired) { setPendingEmail(r.email); setCode(''); setInfo(''); return; }
      finish(r);
    } catch (x: any) { setErr(x.message); }
    finally { setBusy(false); }
  };

  if (pendingEmail && !doctorDone) {
    return (
      <Shell title="Check your email" subtitle={`We sent a 6-digit code to ${pendingEmail}. It expires in 10 minutes.`}>
        <form onSubmit={verify} className="space-y-4">
          {err && <Alert>{err}</Alert>}
          {info && <Alert kind="success">{info}</Alert>}
          <Field label="Verification code">
            <Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))} className="text-center font-mono text-2xl tracking-[0.5em]" />
          </Field>
          <Button className="w-full" loading={busy} disabled={code.length !== 6}>Verify and create account</Button>
          <div className="flex justify-between text-sm">
            <button type="button" onClick={resend} className="font-semibold text-sehat-700 hover:underline">Resend code</button>
            <button type="button" onClick={() => { setPendingEmail(null); setErr(''); }} className="text-ink-500 hover:underline">Change email</button>
          </div>
        </form>
      </Shell>
    );
  }

  if (doctorDone) {
    return (
      <Shell title="Registration received" subtitle="Thank you for joining SehatSlot.">
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-sehat-600" />
          <p className="text-sm text-ink-700">{doctorDone.message}</p>
          <div className="rounded-xl bg-sehat-50 p-4"><div className="text-xs text-ink-500">Your Doctor ID</div><div className="font-mono text-xl font-extrabold">{doctorDone.code}</div></div>
          <Link to="/login" className="btn-primary w-full">Go to log in</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Create your account" subtitle="Join SehatSlot as a patient or a doctor.">
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1" role="tablist">
        {([['patient', 'Patient', UserRound], ['doctor', 'Doctor', Stethoscope]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setErr(''); }} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${kind === k ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="Full name"><Input required minLength={2} autoComplete="name" onChange={set('fullName')} /></Field>
        <Field label="Email"><Input type="email" required autoComplete="email" onChange={set('email')} /></Field>
        <Field label="Password" hint="At least 12 characters"><Input type="password" required minLength={12} autoComplete="new-password" onChange={set('password')} /></Field>
        {kind === 'patient' ? (
          <Field label="Age"><Input type="number" required min={0} max={130} onChange={set('age')} /></Field>
        ) : (
          <>
            <Field label="Medical specialization"><Input required placeholder="e.g. Cardiologist" onChange={set('specialization')} /></Field>
            <Field label="Qualifications"><Input required placeholder="e.g. MBBS, FCPS" onChange={set('qualifications')} /></Field>
            <Field label="Hospital affiliation" hint="Where you currently practice"><Input required onChange={set('affiliation')} /></Field>
            <Field label="Years of experience"><Input type="number" required min={0} max={70} onChange={set('experienceYears')} /></Field>
            <Alert kind="info">Doctor accounts are verified by the SehatSlot team before your profile appears publicly.</Alert>
          </>
        )}
        <Field label="Profile picture" hint="JPG, PNG or WEBP up to 4 MB">
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPic(e.target.files?.[0] || null)} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-sehat-50 file:px-3 file:py-2 file:font-semibold file:text-sehat-700" />
        </Field>
        <p className="text-sm">Read how we handle your information in our <Link className="text-sehat-700 underline" target="_blank" rel="noopener" to="/privacy-policy">Privacy Policy</Link>.</p>
        <Button className="w-full" loading={busy}>Create {kind} account</Button>
      </form>
      {kind === 'patient' && config?.googleClientId && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-ink-300"><span className="h-px flex-1 bg-gray-200" />OR<span className="h-px flex-1 bg-gray-200" /></div>
          <GoogleButton clientId={config.googleClientId} onDone={() => nav('/patient')} />
        </>
      )}
      <p className="mt-6 text-center text-sm text-ink-500">Already registered? <Link to="/login" className="font-semibold text-sehat-700 hover:underline">Log in</Link></p>
    </Shell>
  );
}
