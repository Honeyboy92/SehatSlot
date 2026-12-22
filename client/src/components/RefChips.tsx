/**
 * Secondary reference numbers shown alongside a primary ID on booking/token/payment/refund/patient
 * cards, receipts and lists - e.g. Booking Ref #, Queue Token #, Receipt No., Masked Txn Ref #,
 * MR/Patient Code #, Hospital/Clinic Code #. Renders as small mono-font chips that wrap cleanly
 * on narrow (390px) screens.
 */
export function RefChips({ items }: { items: Array<{ label: string; value?: string | number | null }> }) {
  const visible = items.filter((i) => i.value !== null && i.value !== undefined && i.value !== '');
  if (!visible.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1 rounded-lg bg-gray-50 px-2 py-1 text-[11px] text-ink-600">
          <span className="font-medium text-ink-400">{i.label}</span>
          <span className="font-mono font-semibold text-ink-700">{i.value}</span>
        </span>
      ))}
    </div>
  );
}
