import {useState} from 'react';
import {api} from '../lib/api';
import {Alert,Button,Input,Spinner,Textarea,useLoad} from './ui';

type RequestRow={id:number;name:string;code:string;specialization:string;qualifications:string;pmdc:string;submittedAt:string};

export function ApplyFeatured({profile,reload}:{profile:any;reload:()=>void}) {
  const previous=profile.featureRequest;
  const [number,setNumber]=useState(previous?.pmdc??'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=previous?.status==='pending';
  return <section className="card space-y-4 p-5">
    <h2 className="text-xl font-bold">Featured doctor</h2>
    {!profile.verified ? <p>Complete your doctor verification before applying.</p> :
      profile.featured ? <p>Your profile is approved for Featured placement. Changes to your name, specialty or qualifications require another review.</p> :
      pending ? <p>Under review · PMDC {previous.pmdc}. The founder will check your registration. Check here for the decision.</p> :
      <form className="space-y-4" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        setBusy(true);setError('');
        try {await api.post('/doctor/featured',{pmdc:number.trim()});reload()}
        catch(e:any){setError(e.message)}
        finally{setBusy(false)}
      }}>
        {previous?.reason && <Alert kind="info">{previous.status==='rejected'?'Not approved':'Review required'} · {previous.reason}</Alert>}
        <p>Apply for placement in Featured doctors. The founder will manually check your registration against your profile.</p>
        <dl className="rounded-xl border p-4"><dt className="text-sm">Profile for review</dt><dd className="font-bold">{profile.fullName}</dd><dd>{profile.specialization} · {profile.qualifications}</dd></dl>
        <label className="block"><span className="label">PMDC registration number <span className="auth-required">*</span></span>
          <Input required minLength={3} maxLength={32} autoComplete="off" value={number} onChange={e=>setNumber(e.target.value)} placeholder="Enter your registration number"/>
        </label>
        <p className="text-sm">Use the number on your registration. Do not enter a CNIC. Your number stays off your public profile.</p>
        {error&&<Alert>{error}</Alert>}
        <Button loading={busy}>{previous?'Apply again':'Request review'}</Button>
      </form>}
    <Button type="button" variant="secondary" onClick={reload}>Refresh status</Button>
  </section>
}

function Review({row,refresh}:{row:RequestRow;refresh:()=>void}) {
  const [checked,setChecked]=useState(false);
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function decide(approve:boolean) {
    if(busy)return;
    setBusy(true);setError('');
    try{await api.post('/admin/featured/'+row.id,approve?{approve,checked}:{approve,reason:reason.trim()});refresh()}
    catch(e:any){setError(e.message)}
    finally{setBusy(false)}
  }
  return <article className="space-y-3 border-t py-4">
    <h3 className="font-bold">{row.name} · {row.code}</h3>
    <p>{row.specialization} · {row.qualifications}</p>
    <p>PMDC <strong>{row.pmdc}</strong> · {new Date(row.submittedAt).toLocaleDateString()}</p>
    <a className="inline-block font-semibold underline" href="https://pmdc.pk/" target="_blank" rel="noopener noreferrer">Open PMDC register ↗</a>
    <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>I checked the registration, licence validity, name and qualifications against this profile.</label>
    <label className="block"><span className="label">Reason for rejection (shared with doctor)</span>
      <Textarea rows={2} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    {error&&<Alert>{error}</Alert>}
    <div className="flex flex-wrap gap-3">
      <Button disabled={!checked||busy||!!reason.trim()} onClick={()=>decide(true)}>Approve Featured</Button>
      <Button variant="danger" disabled={reason.trim().length<3||busy} onClick={()=>decide(false)}>Reject request</Button>
    </div>
  </article>
}

export function FeaturedQueue({onChange}:{onChange:()=>void}) {
  const {data,loading,error,reload}=useLoad(()=>api.get<{requests:RequestRow[]}>('/admin/featured'));
  return <section className="card mb-5 space-y-3 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Featured requests</h2>
      <Button variant="secondary" onClick={reload}>Refresh</Button></div>
    {loading?<Spinner/>:error?<Alert>{error}</Alert>:data?.requests.length?
      data.requests.map(row=><Review key={row.id} row={row} refresh={()=>{reload();onChange()}}/>):<p>No pending requests.</p>}
  </section>
}
