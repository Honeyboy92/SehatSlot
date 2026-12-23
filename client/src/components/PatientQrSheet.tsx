import { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Empty, Modal, Spinner } from './ui';
import { TokenCard, TokenData } from './TokenCard';
import { RefChips } from './RefChips';

/** Center-FAB sheet for patients: shows the QR for whichever booking they'd actually need to show at
 *  the hospital right now - today's active token first, otherwise the next upcoming one. */
export function PatientQrSheet({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState<TokenData | null>(null);
  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const { appointments } = await api.get<{ appointments: any[] }>('/patient/appointments');
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
        const withToken = appointments.filter((a) => a.tokenNumber && a.tokenStatus === 'active');
        const pick = withToken.find((a) => a.date === today) || withToken.sort((a, b) => a.date.localeCompare(b.date))[0];
        if (!pick) { setLoading(false); return; }
        setBooking(pick);
        const { token: t } = await api.get<{ token: TokenData }>(`/patient/appointments/${pick.id}/token`);
        setToken(t);
      } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
    })();
  }, []);

  return (
    <Modal title="My appointment QR" onClose={onClose}>
      {loading ? <Spinner /> : err ? <Alert>{err}</Alert> : !token ? (
        <Empty icon={<QrCode className="h-8 w-8" />} title="No active token right now" hint="Once a booking is confirmed and its token is active, it will show up here for quick scanning at reception." />
      ) : (
        <div className="space-y-4">
          <TokenCard token={token} />
          <RefChips items={[
            { label: 'Booking Ref', value: booking?.bookingCode },
            { label: 'Queue Token', value: token.tokenNumber },
            { label: 'Hospital Code', value: booking?.hospitalCode },
          ]} />
        </div>
      )}
    </Modal>
  );
}
