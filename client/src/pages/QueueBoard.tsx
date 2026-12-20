import { Link, useParams } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { api } from '../lib/api';
import { usePoll } from '../lib/poll';
import { Container } from '../components/Layout';
import { StateChip } from '../components/QueuePanels';
import { Alert, Empty, Spinner } from '../components/ui';
import { fmtClock, fmtDate, fmtTime, fmtWait } from '../lib/format';

/** Public waiting-room / home display: token numbers only, never patient names. */
export default function QueueBoard() {
  const { id } = useParams();
  const q = usePoll(() => api.get<any>(`/public/hospitals/${id}/queue`), 5000, [id]);
  if (q.loading) return <Container className="py-10"><Spinner /></Container>;
  if (q.error && !q.data) return <Container className="py-10"><Alert>{q.error}</Alert></Container>;
  const { hospital: h, doctors, date } = q.data;
  return (
    <Container className="py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold"><Radio className="h-7 w-7 text-sehat-600" /> Live queue</h1>
          <p className="mt-1 text-ink-500"><Link to={`/hospitals/${h.id}`} className="font-semibold text-sehat-700 hover:underline">{h.name}</Link> · {fmtDate(date)} · updates every few seconds</p>
        </div>
      </div>
      {doctors.length === 0 ? <div className="card"><Empty icon={<Radio className="h-8 w-8" />} title="No consultations queued today" hint="Doctors appear here once they have confirmed bookings for today." /></div> : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {doctors.map((d: any) => (
            <article key={d.doctorId} className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div><h2 className="font-bold">{d.doctorName}</h2><p className="text-sm text-sehat-700">{d.specialization}</p></div>
                <StateChip s={d.state} />
              </div>
              <div className="mt-4 rounded-2xl bg-sehat-50 p-4 text-center">
                <div className="text-xs font-semibold uppercase tracking-wide text-ink-500">Now serving</div>
                <div className="mt-1 font-mono text-3xl font-extrabold text-sehat-800">{d.nowServing || '—'}</div>
              </div>
              {d.state === 'on_break' && <p className="mt-3 text-sm text-amber-800">On a break until about {fmtClock(d.breakUntil)}</p>}
              {d.delayMinutes > 0 && d.state !== 'closed' && <p className="mt-3 text-sm text-amber-800">Running about {d.delayMinutes} minutes late</p>}
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                <div><dt className="text-xs text-ink-500">Waiting</dt><dd className="font-display text-xl font-bold">{d.waiting}</dd></div>
                <div><dt className="text-xs text-ink-500">Completed</dt><dd className="font-display text-xl font-bold">{d.completed}</dd></div>
                <div><dt className="text-xs text-ink-500">New patient wait</dt><dd className="font-display text-xl font-bold">{d.state === 'closed' || d.state === 'paused' ? '—' : fmtWait(d.newPatientWaitMinutes)}</dd></div>
              </dl>
              {d.nextTokens.length > 0 && (
                <div className="mt-4 border-t border-gray-100 pt-3"><div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">Up next</div>
                  <div className="flex flex-wrap gap-2">{d.nextTokens.map((t: any) => <span key={t.tokenNumber} className="rounded-lg bg-gray-100 px-2.5 py-1 font-mono text-xs">{t.tokenNumber} <span className="font-sans text-ink-500">{fmtTime(t.time)}</span></span>)}</div></div>
              )}
            </article>
          ))}
        </div>
      )}
      <p className="mt-6 text-center text-xs text-ink-500">Patients with a booking can see their own position and waiting time in their SehatSlot account.</p>
    </Container>
  );
}
