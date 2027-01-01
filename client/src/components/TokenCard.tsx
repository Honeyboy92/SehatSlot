import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { countdown } from '../lib/format';
import { Download } from 'lucide-react';
import { fmtDate, fmtDateTime, fmtRange, fmtTime } from '../lib/format';
import { Badge } from './ui';

export interface TokenData {
  tokenNumber: string; verificationCode: string; tokenStatus: string; expiresAt: string; qr: string;
  patientName: string; patientCode: string; doctorName: string; specialization?: string; hospitalName: string;
  date: string; time: string; endTime?: string; bookingCode?: string;
}

/** Renders the token to a PNG so it can be saved or shown at the hospital without internet. */
async function downloadPng(t: TokenData) {
  const W = 720, H = 1120;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#faf9f7'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0e7966'; g.fillRect(0, 0, W, 110);
  g.fillStyle = '#faf9f7'; g.font = '700 38px sans-serif'; g.textAlign = 'center';
  g.fillText('SehatSlot Appointment Token', W / 2, 68);
  g.fillStyle = '#5b6b62'; g.font = '600 24px sans-serif'; g.fillText('VERIFICATION CODE', W / 2, 170);
  g.fillStyle = '#0f1a14'; g.font = '800 64px monospace'; g.fillText(t.verificationCode, W / 2, 245);
  const img = new Image();
  await new Promise<void>((res) => { img.onload = () => res(); img.src = t.qr; });
  g.imageSmoothingEnabled = false;
  g.drawImage(img, W / 2 - 190, 280, 380, 380);
  g.fillStyle = '#5b6b62'; g.font = '600 22px sans-serif'; g.fillText(`Token ${t.tokenNumber}`, W / 2, 705);
  const rows: [string, string][] = [
    ['Patient', `${t.patientName} (${t.patientCode})`], ['Doctor', t.doctorName], ['Hospital', t.hospitalName],
    ...(t.bookingCode ? [['Booking ID', t.bookingCode] as [string, string]] : []), ['Appointment', `${fmtDate(t.date)}, ${fmtTime(t.time)}`], ['Valid until', fmtDateTime(t.expiresAt)],
  ];
  g.textAlign = 'left'; let y = 770;
  for (const [k, v] of rows) {
    g.fillStyle = '#5b6b62'; g.font = '600 22px sans-serif'; g.fillText(k, 60, y);
    g.fillStyle = '#0f1a14'; g.font = '600 24px sans-serif'; g.fillText(v.length > 38 ? v.slice(0, 37) + '…' : v, 250, y);
    y += 52;
  }
  g.textAlign = 'center'; g.fillStyle = '#a3afa8'; g.font = '20px sans-serif';
  g.fillText('Valid for one verification only. Show at the hospital reception.', W / 2, H - 28);
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `sehatslot-${t.tokenNumber}.png`;
  a.click();
}

export function TokenCard({ token }: { token: TokenData }) {
  const { config }=useAuth();
  const [now, setNow] = useState(Date.now);
  const active = token.tokenStatus === 'active';
  const expired = token.tokenStatus === 'expired' || (active && Date.parse(token.expiresAt) <= now);
  const [paper,setPaper] = useState('slip');
  useEffect(() => {
    if (!active || expired) return;
    const id = window.setInterval(() => setNow(Date.now()),1000);
    return () => window.clearInterval(id);
  }, [active,expired,token.expiresAt]);
  return (
    <div data-tilt data-paper={paper} className="ticket tabular-nums mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-ink-100 bg-ink-paper shadow-card">
      <div className="flex items-center justify-between bg-sehat-600 px-5 py-4 text-white">
        <div>
          <div className="text-xs uppercase tracking-wider text-sehat-100">Appointment token</div>
          <div className="font-display text-lg font-bold">{token.tokenNumber}</div>
        </div>
        <Badge status={expired ? 'expired' : token.tokenStatus} />
      </div>
      <div className="px-5 pt-6 text-center">
        <div className="text-xs font-semibold uppercase tracking-widest text-ink-500">Verification code</div>
        {/* Verification code appears ABOVE the QR code */}
        <div className="mt-1 select-all font-display text-3xl font-extrabold tracking-wider" data-testid="verification-code">{token.verificationCode}</div>
        <img src={token.qr} alt={`QR code for token ${token.tokenNumber}`} className="mx-auto mt-3 aspect-square w-full max-w-52 [image-rendering:pixelated]" />
      </div>
      <dl className="mt-5 divide-y divide-ink-50 px-5 pb-2 text-sm">
        {([
          ['Patient', `${token.patientName} · ${token.patientCode}`],
          ['Doctor', token.doctorName],
          ['Hospital', token.hospitalName],
          ...(token.bookingCode ? [['Booking ID', token.bookingCode]] : []),
          ['Appointment', `${fmtDate(token.date)} · ${fmtRange(token.time, token.endTime)}`],
          ['Valid until', fmtDateTime(token.expiresAt)],
        ] as [string, string][]).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="text-ink-500">{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="px-5 py-3 text-sm font-semibold" role="note">
        {expired ? <>Expired. Unused paid tokens may qualify for a {config?.refundPercent ?? 50}% refund. Check Refunds for status.</> : active ? <>Show this code once at reception. <span role="timer">{countdown(token.expiresAt)} remaining</span></> : 'This token is no longer active.'}
      </p>
      <div className="ticket-tools grid gap-2 p-5 pt-3">
        <div className="hidden gap-2 md:flex">
          <select aria-label="Print size" className="input flex-1" value={paper} onChange={e=>setPaper(e.target.value)}>
            <option value="slip">80 mm slip</option><option value="a5">A5 sheet</option>
          </select>
          <button className="btn-primary" onClick={()=>window.print()}>Print</button>
        </div>
        <button className="btn-secondary w-full" onClick={() => downloadPng(token)}><Download className="h-4 w-4" /> Download token (PNG)</button>
      </div>
    </div>
  );
}
