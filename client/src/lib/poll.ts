import { useEffect, useRef, useState } from 'react';

/**
 * Keeps data fresh by re-fetching every `ms` while the tab is visible (and immediately when it becomes visible again).
 * Queue numbers are derived from the database on every request, so each poll returns the true current state.
 */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [tick, setTick] = useState(0);
  const ref = useRef(fn);
  ref.current = fn;

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => { if (live) timer = setTimeout(run, ms); };
    async function run() {
      if (document.hidden) return schedule();
      try {
        const d = await ref.current();
        if (live) { setData(d); setError(''); setFetchedAt(Date.now()); }
      } catch (e: any) {
        if (live) setError(e.message || 'Could not refresh');
      } finally {
        if (live) { setLoading(false); schedule(); }
      }
    }
    const onVisible = () => { if (!document.hidden) { clearTimeout(timer); run(); } };
    document.addEventListener('visibilitychange', onVisible);
    run();
    return () => { live = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, tick, ...deps]);

  return { data, error, loading, fetchedAt, refresh: () => setTick((t) => t + 1) };
}

/** Re-renders every second so countdowns tick between polls. */
export function useClock(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
  return Date.now();
}
