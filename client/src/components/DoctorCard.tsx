import { Link } from 'react-router-dom';
import { Award, Building2, Clock, Scissors, Star } from 'lucide-react';
import { Avatar, Badge } from './ui';
import { DAYS_SHORT, fmtTime, rs } from '../lib/format';

export interface DoctorSummary {
  id: number; fullName: string; profilePicture: string | null; specialization: string; qualifications: string;
  experienceYears: number; isSurgeon: boolean; featured: boolean; bio: string | null; consultationFee: number; doctorCode: string;
  hospitals: { id: number; name: string; type: 'government' | 'private'; location: string }[];
  schedules: { hospitalId: number; day: number; start: string; end: number | string; maxTokens: number }[];
}

/** "Mon, Wed · 9:00 AM - 12:00 PM" grouped by identical time ranges. */
export function timingSummary(s: DoctorSummary['schedules'], hospitalId?: number) {
  const rows = s.filter((x) => hospitalId === undefined || x.hospitalId === hospitalId);
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const k = `${r.start}-${r.end}`;
    groups.set(k, [...(groups.get(k) || []), r.day]);
  }
  return [...groups.entries()].map(([k, days]) => {
    const [a, b] = k.split('-');
    return `${days.map((d) => DAYS_SHORT[d]).join(', ')} · ${fmtTime(a)} - ${fmtTime(String(b))}`;
  });
}

export function DoctorCard({ d }: { d: DoctorSummary }) {
  const timings = timingSummary(d.schedules).slice(0, 2);
  return (
    <article className="card flex h-full flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex gap-4">
        <Avatar src={d.profilePicture} name={d.fullName} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate text-lg font-bold">{d.fullName}</h3>
            {d.featured && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"><Star className="h-3 w-3" /> Top rated</span>}
          </div>
          <p className="text-sm font-semibold text-sehat-700">{d.specialization}{d.isSurgeon && <span className="ml-2 inline-flex items-center gap-1 text-ink-500"><Scissors className="h-3.5 w-3.5" /> Surgeon</span>}</p>
          <p className="mt-0.5 line-clamp-1 text-sm text-ink-500">{d.qualifications}</p>
        </div>
      </div>
      <div className="mt-4 space-y-2 text-sm text-ink-700">
        <div className="flex items-center gap-2"><Award className="h-4 w-4 text-sehat-500" /> {d.experienceYears} {d.experienceYears === 1 ? 'year' : 'years'} experience</div>
        {d.hospitals.length > 0 && (
          <div className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-sehat-500" /><span className="line-clamp-2">{d.hospitals.map((h) => h.name).join(' · ')}</span></div>
        )}
        {timings.length > 0 ? (
          <div className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-sehat-500" /><span>{timings.map((t) => <span key={t} className="block">{t}</span>)}</span></div>
        ) : (
          <div className="flex items-center gap-2 text-ink-500"><Clock className="h-4 w-4" /> Timings not published yet</div>
        )}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
        <div><div className="text-xs text-ink-500">Consultation</div><div className="font-display font-bold">{rs(d.consultationFee)}</div></div>
        <div className="flex gap-2">
          <Link to={`/doctors/${d.id}`} className="btn-secondary !px-3.5">Profile</Link>
          <Link to={`/book/${d.id}`} className="btn-primary !px-3.5">Book token</Link>
        </div>
      </div>
    </article>
  );
}

export const HospitalTypeBadge = ({ type }: { type: 'government' | 'private' }) => <Badge status={type}>{type === 'government' ? 'Government' : 'Private'}</Badge>;
