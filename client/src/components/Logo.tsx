

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sehat-600 text-white shadow-sm">
        <img src="/icon-192.png" alt="" className="h-9 w-9 rounded-xl" />
      </span>
      <span className={`font-display text-xl font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink-900'}`}>
        Sehat<span className={light ? 'text-sehat-300' : 'text-sehat-600'}>Slot</span>
      </span>
    </span>
  );
}
