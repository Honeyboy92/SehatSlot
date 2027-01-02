import { Snow } from '../components/Snow';
import { useState } from 'react';
import { api } from '../lib/api';
import { Container } from '../components/Layout';
import { useLoad } from '../components/ui';

type Desk = {
  id: number; name: string; phone?: string; address?: string; manageStaff: boolean; manageSchedule: boolean;
  report: { status: string; visits: number }[] | null;
  staff: { id: number; role: string; name: string }[] | null;
  schedules: { id: number; doctor: string; weekday: number; start: string; finish: string; active: boolean }[] | null;
};

export default function HospitalDashboard() {
  const {data,loading,error,reload}=useLoad(()=>api.get<Desk>('/hospital/desk'));
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  async function save(body:object) {
    if(busy) return;
    setBusy(true); setNotice('');
    try {await api.post('/hospital/desk',body);setNotice('Changes saved.'); reload();}
    catch(e){setNotice(e instanceof Error ? e.message : 'Could not save changes.');}
    finally {setBusy(false);}
  }
  const input='rounded-xl border border-gray-200 bg-white px-3 py-2 w-full';
  if(loading || error || !data) return <Container className="py-10"><p role="status">{loading?'Loading hospital…':error||'No hospital assigned'}</p>
    {!loading && <button className="btn-secondary" onClick={reload}>Retry</button>}</Container>;
  return <Container className="py-8">
    <div className="clinic-hero portal-heading flex flex-wrap items-center justify-between gap-4">
      <Snow/>
      <div><p className="text-sm font-semibold text-white">Hospital administration</p><h1 className="text-3xl font-bold">{data.name}</h1></div>
      <button className="btn-secondary" onClick={reload} disabled={busy}>Refresh</button>
    </div>
    <p role="status" className="my-3">{notice}</p>
    <section className="card p-5">
      <h2 className="font-bold">Visits over the last 30 days</h2>
      <div className="mt-4 flex flex-wrap gap-6">{data.report?.length?data.report.map(r=><div key={r.status}>
        <strong className="block text-2xl">{r.visits}</strong>{r.status.replaceAll('_',' ')}
      </div>):'No visits recorded'}</div>
    </section>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <section className="card p-5"><h2 className="mb-3 font-bold">Contact details</h2>
          {data.manageStaff?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({kind:'contact',phone:f.get('phone'),address:f.get('address')});}}>
            <label className="block">Phone<input required name="phone" type="tel" minLength={5} maxLength={30} className={input} defaultValue={data.phone??''}/></label>
            <label className="block">Address<input required minLength={3} maxLength={250} name="address" className={input} defaultValue={data.address??''}/></label>
            <button className="btn-primary" disabled={busy}>Save details</button></form>:<p>{data.address} · {data.phone}</p>}
        </section>
        <section className="card p-5"><h2 className="mb-3 font-bold">Staff</h2>
          {data.staff?.length?data.staff.map(s=><div className="flex items-center justify-between gap-3 border-t border-gray-100 py-3" key={s.id}>
            <span>{s.name} · {s.role}</span>
            {data.manageStaff && s.role==='receptionist' && <button disabled={busy} className="btn-secondary" onClick={()=>{if(window.confirm('Remove this hospital assignment for '+s.name+'?'))void save({kind:'removeReceptionist',id:s.id});}}>Remove</button>}
          </div>):<p>No assigned staff</p>}
          {data.manageStaff && <form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();void save({kind:'attach',email:new FormData(e.currentTarget).get('email')});}}>
            <label>Verified doctor email<input type="email" name="email" required className={input}/></label>
            <button className="btn-primary" disabled={busy}>Assign doctor</button></form>}
          {data.manageStaff && <form className="mt-6 space-y-3 border-t pt-4" onSubmit={e=>{
            e.preventDefault();
            const form=e.currentTarget;
            const fields=new FormData(form);
            void save({kind:'createReceptionist',fullName:fields.get('fullName'),email:fields.get('email'),password:fields.get('password')});
            form.querySelector<HTMLInputElement>('input[type=password]')!.value='';
          }}>
            <h3 className="font-bold">New receptionist for {data.name}</h3>
            <label className="block">Full name<input required name="fullName" minLength={2} maxLength={100} className={input}/></label>
            <label className="block">Receptionist email<input required type="email" name="email" className={input}/></label>
            <label className="block">Password (12 or more characters)<input required type="password" autoComplete="new-password" name="password" minLength={12} maxLength={72} className={input}/></label>
            <button className="btn-primary" disabled={busy}>Create receptionist</button>
          </form>}
        </section>
      </div>
      <section className="card p-5"><h2 className="mb-3 font-bold">Weekly schedules</h2>
        {data.schedules?.length?data.schedules.map(s=><div key={s.id} className="flex items-center justify-between gap-3 border-t border-gray-100 py-4">
          <div><strong>{s.doctor}</strong><p>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][s.weekday]} · {s.start.slice(0,5)} – {s.finish.slice(0,5)} · {s.active?'Active':'Paused'}</p></div>
          {data.manageSchedule && <button className="btn-secondary" disabled={busy} onClick={()=>void save({kind:'schedule',id:s.id,active:!s.active})}>{s.active?'Pause':'Resume'}</button>}
        </div>):<p>No schedules</p>}
      </section>
    </div>
  </Container>;
}
