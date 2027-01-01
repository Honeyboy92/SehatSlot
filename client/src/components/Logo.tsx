

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <picture className="shrink-0">
        <source media="(min-width: 1024px) and (prefers-reduced-motion: no-preference)" srcSet="/pulse-logo.gif" />
        <img src="/icon-192.png?v=27" alt="" width={36} height={36} className="h-9 w-9" />
      </picture>
      <span className={`font-display text-xl font-bold tracking-tight ${light ? 'text-white' : 'text-[#0b201c]'}`}>
        Sehat<span className={light ? 'text-sehat-200' : 'text-[color:var(--primary)]'}>Slot</span>
      </span>
    </span>
  );
}
