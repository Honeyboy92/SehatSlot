

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
      <span className={`font-display text-xl font-extrabold tracking-tight ${light ? 'text-white' : 'text-[#0b201c]'}`}>
        Sehat<span className={light ? 'text-[#ffac94]' : 'text-[#ff7054]'}>Slot</span>
      </span>
    </span>
  );
}
