import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff } from 'lucide-react';
import { Alert } from './ui';

/** Camera QR scanner. Calls onScan once per detected code (ignores repeats for 3 seconds). */
export function QrScanner({ onScan }: { onScan: (text: string) => void }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const scanner = useRef<Html5Qrcode | null>(null);
  const last = useRef({ text: '', at: 0 });
  const cb = useRef(onScan);
  cb.current = onScan;

  const stop = async () => {
    const s = scanner.current;
    scanner.current = null;
    if (s) {
      try { if (s.isScanning) await s.stop(); s.clear(); } catch { /* already stopped */ }
    }
    setRunning(false);
  };

  const start = async () => {
    setError('');
    try {
      const s = new Html5Qrcode('qr-reader');
      scanner.current = s;
      await s.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          const now = Date.now();
          if (text === last.current.text && now - last.current.at < 3000) return;
          last.current = { text, at: now };
          cb.current(text);
        },
        () => {}
      );
      setRunning(true);
    } catch (e: any) {
      scanner.current = null;
      setError(
        /permission|denied|NotAllowed/i.test(String(e))
          ? 'Camera access was blocked. Allow the camera in your browser settings, or type the verification code instead.'
          : 'Could not start the camera on this device. You can type the verification code instead.'
      );
    }
  };

  useEffect(() => () => { void stop(); }, []);

  return (
    <div>
      <div id="qr-reader" className={`mx-auto w-full max-w-sm overflow-hidden rounded-2xl bg-black/5 ${running ? '' : 'hidden'}`} />
      {!running && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-gray-200 p-8 text-center">
          <Camera className="h-10 w-10 text-sehat-500" />
          <p className="text-sm text-ink-500">Point the camera at the patient's QR code.</p>
          <button className="btn-primary" onClick={start}>Start camera</button>
        </div>
      )}
      {running && <button className="btn-secondary mx-auto mt-3" onClick={stop}><CameraOff className="h-4 w-4" /> Stop camera</button>}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </div>
  );
}
