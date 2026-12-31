

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
      <span className={`font-display text-xl font-bold tracking-tight ${light ? 'text-white' : 'text-[#0b201c]'}`}>
        Sehat<span className={light ? 'text-sehat-200' : 'text-[color:var(--primary)]'}>Slot</span>
      </span>
    </span>
  );
}
