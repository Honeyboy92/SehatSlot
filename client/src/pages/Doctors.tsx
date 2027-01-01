import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Award, Building2, Clock, GraduationCap, MapPin, Phone, Search, Scissors, Stethoscope } from 'lucide-react';
import { api, qs } from '../lib/api';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge, feeLabel, nextSlotLabel } from '../components/DoctorCard';
import { Alert, Avatar, Empty, PageHeader, Select, Spinner, useLoad } from '../components/ui';
import { DAYS, fmtTime, karachiDate, rs } from '../lib/format';

const KARACHI_AREAS = [
  'Clifton', 'DHA', 'Saddar', 'Gulshan-e-Iqbal', 'North Nazimabad', 'Gulistan-e-Johar',
  'Nazimabad', 'PECHS', 'Malir', 'Korangi', 'Shah Faisal', 'Gulberg', 'North Karachi',
  'Federal B Area', 'Lyari', 'Orangi Town', 'Landhi', 'Bahadurabad', 'Tariq Road', 'Scheme 33',
];

export function FindDoctors() {
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState(sp.get('search') || '');
  const specialization = sp.get('specialization') || '';
  const hospitalId = sp.get('hospitalId') || '';
  const surgeon = sp.get('surgeon') === 'true';
  const sort = sp.get('sort') || 'experience';
  const location = sp.get('location') || '';
  const maxFee = sp.get('maxFee') || '';
  const minExperience = sp.get('minExperience') || '';
  const date = sp.get('date') || '';

  const specs = useLoad(() => api.get<{ specializations: string[] }>('/public/specializations'));
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'));
  const urlSearch = sp.get('search') || '';
  const list = useLoad(
    () => api.get<{ doctors: DoctorSummary[] }>(`/public/doctors${qs({ search: urlSearch, specialization, hospitalId, surgeon, sort, location, maxFee, minExperience, date })}`),
    [urlSearch, specialization, hospitalId, surgeon, sort, location, maxFee, minExperience, date]
  );

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    setSp(n, { replace: true });
  };
  // Debounce the search box into the URL
  useEffect(() => {
    const t = setTimeout(() => search !== urlSearch && set('search', search.trim()), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sp]);

  const filtered = Boolean(location || maxFee || minExperience || date || specialization || hospitalId || surgeon || search || sort !== 'experience');
  const reset = () => {
    setSearch('');
    setSp({}, { replace: true });
  };

  return (
    <Container className="py-10">
      <PageHeader title="Find a doctor" subtitle="Verified doctors at Karachi's private hospitals and clinics. Filter by area, fee and availability." />
      <div className="card mb-5 grid grid-cols-1 gap-3 p-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
          <input className="input !pl-9" type="search" placeholder="Doctor or specialty" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search doctors" />
        </div>
        <Select aria-label="Specialization" value={specialization} onChange={(e) => set('specialization', e.target.value)}>
          <option value="">All specializations</option>
          {specs.data?.specializations.map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select aria-label="Hospital" value={hospitalId} onChange={(e) => set('hospitalId', e.target.value)}>
          <option value="">All hospitals & clinics</option>
          {hospitals.data?.hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </Select>
        <Select aria-label="Sort by" value={sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="experience">Most experienced</option>
          <option value="fee_asc">Fee: low to high</option>
          <option value="fee_desc">Fee: high to low</option>
          <option value="earliest">Earliest available</option>
          <option value="name">Name A-Z</option>
        </Select>
        <input className="input" placeholder="Area (e.g. Clifton)" aria-label="Area" defaultValue={location} onBlur={(e) => set('location', e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && set('location', (e.target as HTMLInputElement).value.trim())} />
        <Select aria-label="Maximum fee" value={maxFee} onChange={(e) => set('maxFee', e.target.value)}>
          <option value="">Any fee</option>
          {[1000, 1500, 2000, 3000, 5000].map((v) => <option key={v} value={v}>Up to {rs(v)}</option>)}
        </Select>
        <Select aria-label="Minimum experience" value={minExperience} onChange={(e) => set('minExperience', e.target.value)}>
          <option value="">Any experience</option>
          {[5, 10, 15, 20].map((v) => <option key={v} value={v}>{v}+ years</option>)}
        </Select>
        <input type="date" className="input" aria-label="Available on date" min={karachiDate(0)} value={date} onChange={(e) => set('date', e.target.value)} title="Show only doctors with open slots on this date" />
        <Select aria-label="Pick an area in Karachi" value={KARACHI_AREAS.includes(location) ? location : ''} onChange={(e) => set('location', e.target.value)}>
          <option value="">Pick an area in Karachi</option>
          {KARACHI_AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
          <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
            <input type="checkbox" className="h-4 w-4 accent-sehat-600" checked={surgeon} onChange={(e) => set('surgeon', e.target.checked ? 'true' : '')} />
            <Scissors className="h-4 w-4 text-sehat-600" /> Surgeons only
          </label>
          {filtered && <button className="text-sm font-semibold text-sehat-700 underline" onClick={reset}>Clear all filters</button>}
        </div>
      </div>
      {list.loading || search.trim() !== urlSearch.trim() ? <div role="status" className="flex items-center justify-center gap-3 text-sehat-700"><Spinner />Finding doctors...</div> : list.error ? <div role="alert"><Alert>{list.error}</Alert><button className="btn-secondary mt-3" onClick={list.reload}>Retry search</button></div> : list.data!.doctors.length === 0 ? (
        <div className="card"><Empty icon={<Stethoscope className="h-8 w-8" />} title="No doctors match your search" hint={date ? "No open slots for these filters. Try another date or specialty." : "Try a different name, specialization or hospital."} />{filtered && <div className="flex justify-center pb-6"><button className="btn-primary" onClick={reset}>Show all doctors</button></div>}</div>
      ) : (
        <>
          <p role="status" className="mb-4 text-sm font-semibold text-sehat-700">{list.data!.doctors.length} doctor{list.data!.doctors.length === 1 ? '' : 's'} found</p>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{list.data!.doctors.map((d) => <DoctorCard key={d.id} d={d} visitDate={date} />)}</div>
        </>
      )}
    </Container>
  );
}

export function DoctorDetails() {
  const { id } = useParams();
  const { data, error, loading } = useLoad(() => api.get<{ doctor: DoctorSummary }>(`/public/doctors/${id}`), [id]);
  if (loading) return <Container className="py-10"><Spinner /></Container>;
  if (error || !data) return <Container className="py-10"><Alert>{error || 'Doctor not found'}</Alert><Link to="/doctors" className="btn-secondary mt-4">Back to doctors</Link></Container>;
  const d = data.doctor;

  return (
    <Container className="py-10">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card flex flex-col gap-5 p-6 sm:flex-row">
            <Avatar src={d.profilePicture} name={d.fullName} size={112} />
            <div>
              <h1 className="text-3xl font-extrabold">{d.fullName}</h1>
              <p className="mt-1 text-lg font-semibold text-sehat-700">{d.specialization}</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-700">
                <span className="flex items-center gap-1.5"><GraduationCap className="h-4 w-4 text-sehat-500" /> {d.qualifications}</span>
                <span className="flex items-center gap-1.5"><Award className="h-4 w-4 text-sehat-500" /> {d.experienceYears} years experience</span>
                {d.isSurgeon && <span className="flex items-center gap-1.5"><Scissors className="h-4 w-4 text-sehat-500" /> Surgeon</span>}
              </div>
              <p className="mt-2 text-xs text-ink-500">Doctor ID: {d.doctorCode}</p>
            </div>
          </div>
          {d.bio && <div className="card p-6"><h2 className="text-lg font-bold">About</h2><p className="mt-2 whitespace-pre-line leading-relaxed text-ink-700">{d.bio}</p></div>}
          <div className="card p-6">
            <h2 className="mb-4 text-lg font-bold">Hospitals & timings</h2>
            {d.hospitals.length === 0 ? <p className="text-sm text-ink-500">No hospital affiliation published yet.</p> : (
              <div className="space-y-4">
                {d.hospitals.map((h) => (
                  <div key={h.id} className="rounded-xl border border-gray-100 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={`/hospitals/${h.id}`} className="flex items-center gap-2 font-bold hover:text-sehat-700"><Building2 className="h-4 w-4 text-sehat-500" /> {h.name}</Link>
                      <HospitalTypeBadge type={h.type} />
                    </div>
                    <div className="mt-1 space-y-0.5 text-sm text-ink-500">
                      <div className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {[h.address, h.location].filter(Boolean).join(', ')}</div>
                      {h.phone && <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {h.phone}</div>}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold">{rs(h.fee ?? d.consultationFee)} <span className="text-xs font-normal text-ink-500">consultation</span></span>
                      <Link to={`/book/${d.id}?hospitalId=${h.id}`} className="btn-primary !px-3 !py-1.5">Book here</Link>
                    </div>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {d.schedules.filter((s) => s.hospitalId === h.id).length === 0 && <li className="text-ink-500">Timings not published yet</li>}
                      {d.schedules.filter((s) => s.hospitalId === h.id).map((s, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-x-2">
                          <Clock className="h-3.5 w-3.5 text-sehat-500" /> <span className="w-24 font-medium">{DAYS[s.day]}</span> {fmtTime(s.start)} – {fmtTime(String(s.end))}
                          <span className="text-xs text-ink-500">· {s.slotMinutes ?? 15} min/patient · up to {s.maxTokens} patients{s.breaks?.length ? ` · break ${s.breaks.map((b) => `${fmtTime(b.start)}–${fmtTime(b.end)}`).join(', ')}` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <aside>
          <div className="card sticky top-24 p-6">
            <div className="text-sm text-ink-500">Consultation fee</div>
            <div className="font-display text-3xl font-extrabold">{feeLabel(d)}</div>
            <p className="mt-1 text-xs text-ink-500">Fee depends on the hospital or clinic. Subscribers get discounted pricing.</p>
            <div className={`mt-4 rounded-lg px-3 py-2 text-sm font-semibold ${d.nextAvailable ? 'bg-sehat-50 text-sehat-800' : 'bg-gray-50 text-ink-500'}`}>{d.nextAvailable ? `Next available: ${nextSlotLabel(d.nextAvailable)}` : 'No open slots right now'}</div>
            <Link to={`/book/${d.id}${d.nextAvailable ? `?hospitalId=${d.nextAvailable.hospitalId}` : ''}`} className="btn-primary mt-4 w-full">Book appointment</Link>
          </div>
        </aside>
      </div>
    </Container>
  );
}
