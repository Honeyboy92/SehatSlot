import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, MapPin, Phone, Radio, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { Container } from '../components/Layout';
import { DoctorCard, DoctorSummary, HospitalTypeBadge } from '../components/DoctorCard';
import { Alert, Empty, PageHeader, Select, Spinner, useLoad } from '../components/ui';
import { rs } from '../lib/format';
import { HospitalMapLink, KarachiMap } from '../components/KarachiMap';

export function Hospitals() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const { data, loading, error } = useLoad(() => api.get<{ hospitals: any[] }>(`/public/hospitals${qs({ search, type })}`), [search, type]);

  return (
    <Container className="py-10">
      <PageHeader title="Hospitals" subtitle="Private hospitals and clinics where you can book an exact appointment time." />
      <div className="card mb-8 grid gap-3 p-4 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
          <input className="input !pl-9" placeholder="Search by hospital name or location" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search hospitals" />
        </div>
        <Select aria-label="Hospital type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Hospitals & clinics</option>
          <option value="private">Private hospitals</option>
          <option value="clinic">Clinics</option>
        </Select>
      </div>
      {!loading && !error && <div className="mb-8"><KarachiMap hospitals={data!.hospitals} /></div>}
      {loading ? <Spinner /> : error ? <Alert>{error}</Alert> : data!.hospitals.length === 0 ? (
        <div className="card"><Empty icon={<Building2 className="h-8 w-8" />} title="No hospitals found" hint="Try a different name or area." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {data!.hospitals.map((h) => (
            <Link key={h.id} to={`/hospitals/${h.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              {h.image ? <img src={h.image} alt={h.name} className="h-40 w-full object-cover" /> : <div className="flex h-40 items-center justify-center bg-gradient-to-br from-sehat-50 to-sehat-100 text-sehat-500"><Building2 className="h-12 w-12" /></div>}
              <div className="p-5">
                <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold group-hover:text-sehat-700">{h.name}</h3><HospitalTypeBadge type={h.type} /></div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-500"><MapPin className="h-4 w-4" /> {h.location}</p>
                <p className="mt-3 text-sm font-medium text-sehat-700">{h.doctorCount} doctor{h.doctorCount === 1 ? '' : 's'} available</p>
                {h.minFee != null && <p className="text-xs text-ink-500">Consultation from {rs(h.minFee)}{h.maxFee > h.minFee ? ` to ${rs(h.maxFee)}` : ''}</p>}
                <div className="mt-2"><HospitalMapLink h={h} /></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}

export function HospitalDetails() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(() => api.get<{ hospital: any; doctors: DoctorSummary[] }>(`/public/hospitals/${id}`), [id]);
  if (loading) return <Container className="py-10"><Spinner /></Container>;
  if (error || !data) return <Container className="py-10"><Alert>{error || 'Hospital not found'}</Alert></Container>;
  const h = data.hospital;
  return (
    <Container className="py-10">
      <div className="card overflow-hidden">
        {h.image ? <img src={h.image} alt={h.name} className="h-56 w-full object-cover sm:h-72" /> : <div className="flex h-40 items-center justify-center bg-gradient-to-br from-sehat-50 to-sehat-100 text-sehat-500"><Building2 className="h-14 w-14" /></div>}
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-extrabold">{h.name}</h1><HospitalTypeBadge type={h.type} /></div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-700">
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-sehat-500" /> {[h.address, h.location].filter(Boolean).join(', ')}</span>
            {h.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-sehat-500" /> {h.phone}</span>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to={`/hospitals/${h.id}/queue`} className="btn-secondary"><Radio className="h-4 w-4" /> Live queue board</Link>
            <HospitalMapLink h={h} />
          </div>
          {h.details && <p className="mt-4 max-w-3xl whitespace-pre-line leading-relaxed text-ink-700">{h.details}</p>}
        </div>
      </div>
      {h.latitude != null && h.longitude != null && <div className="mt-6"><KarachiMap hospitals={[h]} height={260} /></div>}
      <h2 className="mb-5 mt-10 text-2xl font-extrabold">Doctors at this hospital</h2>
      {data.doctors.length === 0 ? <div className="card"><Empty title="No verified doctors yet" hint="Doctors appear here once they are verified and linked to this hospital." /></div> : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">{data.doctors.map((d) => <DoctorCard key={d.id} d={d} />)}</div>
      )}
    </Container>
  );
}
