import {useState,useEffect} from 'react';
import {startRegistration} from '@simplewebauthn/browser';
import {useAuth} from '../lib/auth';
import {api,qs} from '../lib/api';
import {Alert,Button,Input,Field,Select,Spinner,useLoad} from './ui';

type Incident={id:string;category:string;area:string;action:string;attempts:number;severity:string;created_at:string;reviewed_at:string|null};
type Session={id:number;role:string;expires_at:string};
type Summary={
  regions:{lat:number;lon:number;count:number}[]|null;
  totals:Record<string,string>;events:Incident[];sessions:Session[];
  audit:{user_id:number;action:string;created_at:string}[];
  status:{lockdown_until:string|null;restrictions:string;pending:string;failed_mail:string;suspended:string};
  alerts:boolean;mfa:boolean
};
const date=(value:string)=>new Date(value).toLocaleString();
export function SecuritySettings(){
  const {user}=useAuth();
  const [err,setErr]=useState('');
  const [busy,setBusy]=useState(false);
  async function logout(){
    if(!window.confirm('Sign out on all devices including this one?')) return;
    setBusy(true);
    try{await api.post('/auth/logout-all');window.location.replace('/login')}
    catch{setErr('Unable to revoke sessions. Please retry.');setBusy(false)}
  }
  return <section className="mx-auto max-w-xl space-y-4 p-4">
    <h1 className="text-xl font-bold">Sign-in and devices</h1>
    {user && !['doctor','patient'].includes(user.role) && <AccountSecurity/>}
    <Button loading={busy} onClick={logout}>Sign out on all devices</Button>
    {err && <Alert>{err}</Alert>}
  </section>
}
export function AccountSecurity(){
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [password,setPassword]=useState('');
  const [code,setCode]=useState('');
  const [waiting,setWaiting]=useState(false);
  async function enroll(){
    setError('');setBusy(true);
    try{
      const r=await api.post('/auth/passkey',{password,code:code||undefined});
      if(r.emailCode){setWaiting(true);return}
      const registration=await startRegistration({optionsJSON:r.options});
      await api.post('/auth/passkey',{password,registration,challenge:r.options.challenge});
      window.location.assign('/login');
    }catch(e){setError(e instanceof Error?e.message:'Could not enroll');setCode('');setWaiting(false)}
    finally{setBusy(false)}
  }
  return <details className="card p-4"><summary className="cursor-pointer font-bold">Account security</summary>
    <p className="my-3 text-sm">Adding a passkey signs out all devices. Future sign-ins require a compatible browser and your passkey. Native Android passkey sign-in is unavailable. Keep a synced backup before enrolling.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Current password"><Input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></Field>
      {waiting && <Field label="8-digit code sent to your email"><Input inputMode="numeric" maxLength={8} value={code} onChange={e=>setCode(e.target.value)}/></Field>}
      <Button loading={busy} disabled={!password || (waiting && code.length!==8)} onClick={enroll}>{waiting?'Confirm and add passkey':'Email enrollment code'}</Button>
    </div>{error && <Alert>{error}</Alert>}
  </details>
}
export default function SecurityCenter(){
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const [severity,setSeverity]=useState('');
  const [tick,setTick]=useState(0);
  useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden)setTick(t=>t+1)},30000);return()=>clearInterval(timer)},[]);
  const {data,error,loading,reload}=useLoad(()=>api.get<Summary>('/security'+qs({search:filter,severity})),[filter,severity,tick]);
  const [action,setAction]=useState('');
  const [target,setTarget]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function apply(){
    if(!window.confirm('Confirm '+action+' for '+(target?'#'+target:'SehatSlot')+'?'))return;
    setBusy(true);setMessage('');
    try{
      await api.post('/security/action',{action,target:target?Number(target):undefined,confirmed:true,password});
      setMessage('Action recorded.');setAction('');setTarget('');reload();
    }catch(e){setMessage(e instanceof Error?e.message:'Action failed')}
    finally{setBusy(false);setPassword('')}
  }
  if(error)return <div><Alert>{error}</Alert><Button onClick={reload}>Retry</Button></div>;
  if(!data)return <Spinner/>;
  const {totals,status}=data;
  const locked=!!status.lockdown_until;
  return <section className="space-y-4">
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-extrabold">Security Center</h2>
        <p role="status">{locked?'Maintenance until '+date(status.lockdown_until!):Number(totals.urgent)?'High priority events need review':'No open high priority events in the past 24 hours'}</p></div>
        <Button variant="secondary" onClick={reload} loading={loading}>Refresh</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries({total:'Events',failed:'Failed logins',blocked:'Denied or restricted',urgent:'High priority open'}).map(([key,label])=>
          <div key={key} className="rounded-xl bg-sehat-50 p-3"><strong className="block text-2xl text-sehat-800">{totals[key]}</strong>{label} · 24h</div>)}
      </div>
      <div className="text-sm">Login restrictions {status.restrictions} · Suspended accounts {status.suspended}<br/>
      Alert email {data.alerts?'configured':'unconfigured'} · Unsent {status.pending} · Retries exhausted {status.failed_mail}<br/>
      Staff MFA {data.mfa?'required':'only for enrolled passkeys'} · Backup status unavailable</div>
    </div>
    <AccountSecurity/>
    <details className="card p-4"><summary className="cursor-pointer font-bold">Approximate activity · 24h</summary>
      {data.regions===null?<p>Regional monitoring is off.</p>:data.regions.length===0?<p>No region has three or more recorded events.</p>:
      <><p>Estimated by network location. Each point spans five degrees. Only areas with at least three events are shown.</p>
      <svg className="my-3 w-full rounded-xl bg-sehat-50" viewBox="0 0 360 180" role="img" aria-label="Security events by longitude and latitude">
        {Array.from({length:11},(_,i)=><path key={i} stroke="#acd6cf" strokeWidth=".5" d={'M'+(i+1)*30+' 0v180'}/>)}
        {Array.from({length:5},(_,i)=><path key={i} stroke="#acd6cf" strokeWidth=".5" d={'M0 '+(i+1)*30+'h360'}/>)}
        {data.regions.map(r=><circle key={r.lat+':'+r.lon} cx={180+r.lon} cy={90-r.lat} r={Math.min(10,Math.sqrt(r.count)+1)} fill="#0f766e"><title>{r.count} events</title></circle>)}
      </svg>{data.regions.map(r=><p key={r.lat+':'+r.lon}>{r.lat}° latitude, {r.lon}° longitude · {r.count} events</p>)}</>}
    </details>
    <div className="card space-y-3 p-4">
      <h3 className="font-bold">Incident history · latest 100 matches</h3>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setFilter(search)}}>
        <Input className="!w-auto min-w-0 flex-1" aria-label="Search incidents" placeholder="SEC number, category or area" maxLength={50} value={search} onChange={e=>setSearch(e.target.value)}/>
        <Select className="!w-auto" aria-label="Severity" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All severities</option>{['critical','high','medium','info'].map(s=><option key={s}>{s}</option>)}</Select>
        <Button>Search</Button>
      </form>
      {!data.events.length && <p>No matching events.</p>}
      {data.events.map(e=><article key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm">
        <div><b className={['critical','high'].includes(e.severity)?'text-red-700':'text-sehat-800'}>{e.severity.toUpperCase()} · SEC-{e.id}</b>
        <p>{e.category.replaceAll('_',' ')} · {e.area} · {e.action} · {e.attempts} attempt(s)</p><time>{date(e.created_at)}</time></div>
        {e.reviewed_at?'Reviewed':<Button variant="secondary" onClick={()=>{setAction('review');setTarget(e.id);setPassword('');document.getElementById('controls')?.scrollIntoView()}}>Review</Button>}
      </article>)}
    </div>
    <div id="controls" className="card space-y-3 p-4">
      <h3 className="font-bold">Emergency controls</h3>
      <p className="text-sm">Maintenance pauses most non-founder writes for 15 minutes. Sign-in and recovery stay available. Founders cannot be suspended here.</p>
      <Select aria-label="Action" value={action} onChange={e=>{setAction(e.target.value);setTarget('');setPassword('')}}>
        <option value="">Choose action</option><option value="review">Mark incident reviewed</option>
        <option value="suspend">Suspend account for 15 minutes</option><option value="revoke">Revoke all sessions for a user</option>
        <option value="lock">Start maintenance</option><option value="unlock">End maintenance</option>
      </Select>
      {action && <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void apply()}}>
        {!['lock','unlock'].includes(action)&&<Field label={action==='review'?'Incident number':'User ID'}><Input required type="number" min={1} value={target} onChange={e=>setTarget(e.target.value)}/></Field>}
        <Field label="Founder password"><Input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></Field>
        <Button loading={busy}>Confirm {action}</Button></form>}
      <p role="status">{message}</p>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card space-y-2 p-4 text-sm"><h3 className="font-bold">Unexpired staff sessions · latest 100</h3>
        <p>Legacy sign-ins are excluded.</p>{!data.sessions.length&&<p>No tracked sessions.</p>}
        {data.sessions.map((s,i)=><p key={i}>#{s.id} · {s.role} · expires {date(s.expires_at)}</p>)}</div>
      <div className="card space-y-2 p-4 text-sm"><h3 className="font-bold">Audit log · latest 30</h3>{!data.audit.length&&<p>No activity.</p>}
        {data.audit.map((a,i)=><p key={i}>{date(a.created_at)} · #{a.user_id??'system'} · {a.action}</p>)}</div>
    </div>
  </section>
}
