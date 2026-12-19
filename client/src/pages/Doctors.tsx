import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Award, Building2, Clock, GraduationCap, Search, Scissors, Stethoscope } from 'lucide-react';
import { api, qs } from '../lib/api';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge, timingSummary } from '../components/DoctorCard';
import { Alert, Avatar, Empty, PageHeader, Select, Spinner, useLoad } from '../components/ui';
import { DAYS, rs } from '../lib/format';

export function FindDoctors() {
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState(sp.get('search') || '');
  const specialization = sp.get('specialization') || '';
  const hospitalId = sp.get('hospitalId') || '';
  const surgeon = sp.get('surgeon') === 'true';
  const sort = sp.get('sort') || 'experience';

  const specs = useLoad(() => api.get<{ specializations: string[] }>('/public/specializations'));
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/public/hospitals'));
  const urlSearch = sp.get('search') || '';
  const list = useLoad(
    () => api.get<{ doctors: DoctorSummary[] }>(`/public/doctors${qs({ search: urlSearch, specialization, hospitalId, surgeon, sort })}`),
    [urlSearch, specialization, hospitalId, surgeon, sort]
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
  }, [search]);

  return (
    <Container className="py-10">
      <PageHeader title="Find a doctor" subtitle="Verified doctors across Karachi's government and private hospitals." />
      <div className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
          <input className="input !pl-9" placeholder="Search by doctor name or specialization" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search doctors" />
        </div>
        <Select aria-label="Specialization" value={specialization} onChange={(e) => set('specialization', e.target.value)}>
          <option value="">All specializations</option>
          {specs.data?.specializations.map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select aria-label="Hospital" value={hospitalId} onChange={(e) => set('hospitalId', e.target.value)}>
          <option value="">All hospitals</option>
          {hospitals.data?.hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </Select>
        <Select aria-label="Sort by" value={sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="experience">Most experienced</option>
          <option value="fee_asc">Fee: low to high</option>
          <option value="fee_desc">Fee: high to low</option>
          <option value="name">Name A-Z</option>
        </Select>
        <label className="flex items-center gap-2 text-sm font-medium text-ink-700 sm:col-span-2 lg:col-span-5">
          <input type="checkbox" className="h-4 w-4 accent-sehat-600" checked={surgeon} onChange={(e) => set('surgeon', e.target.checked ? 'true' : '')} />
          <Scissors className="h-4 w-4 text-sehat-600" /> Surgeons only
        </label>
      </div>
      {list.loading ? <Spinner /> : list.error ? <Alert>{list.error}</Alert> : list.data!.doctors.length === 0 ? (
        <div className="card"><Empty icon={<Stethoscope className="h-8 w-8" />} title="No doctors match your search" hint="Try a different name, specialization or hospital." /></div>
      ) : (
        <>
          <p className="mb-4 text-sm text-ink-500">{list.data!.doctors.length} doctor{list.data!.doctors.length === 1 ? '' : 's'} found</p>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">{list.data!.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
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
                    <p className="mt-1 text-sm text-ink-500">{h.location}</p>
                    <ul className="mt-3 space-y-1 text-sm">
                      {d.schedules.filter((s) => s.hospitalId === h.id).length === 0 && <li className="text-ink-500">Timings not published yet</li>}
                      {d.schedules.filter((s) => s.hospitalId === h.id).map((s, i) => (
                        <li key={i} className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-sehat-500" /> <span className="w-24 font-medium">{DAYS[s.day]}</span> {timingSummary([s])[0].split('·')[1]}</li>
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
            <div className="font-display text-3xl font-extrabold">{rs(d.consultationFee)}</div>
            <p className="mt-1 text-xs text-ink-500">Subscribers get discounted token pricing.</p>
            <Link to={`/book/${d.id}`} className="btn-primary mt-5 w-full">Book appointment token</Link>
          </div>
        </aside>
      </div>
    </Container>
  );
}
