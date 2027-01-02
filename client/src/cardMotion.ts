// Share a single pointer listener across public pages and dashboard tiles.
const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
let active: HTMLElement | null = null;
let frame = 0;

function resetTilt() {
  cancelAnimationFrame(frame);
  active?.style.removeProperty('--card-tilt');
  active = null;
}

function moveCard(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return resetTilt();
  const card = event.target.closest<HTMLElement>('[data-tilt], .card, .specialties a, .care-actions a, .plan-list > div, .token-sales');
  if (active !== card) resetTilt();
  if (!card) return;
  active = card;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = (event.clientX - r.left) / r.width - 0.5;
    const y = (event.clientY - r.top) / r.height - 0.5;
    card.style.setProperty('--card-tilt', `perspective(1100px) rotateX(${-y * 6}deg) rotateY(${x * 6}deg)`);
  });
}

function syncMotion() {
  resetTilt();
  document.removeEventListener('pointermove', moveCard);
  if (motion.matches) document.addEventListener('pointermove', moveCard, { passive: true });
}
motion.addEventListener('change', syncMotion);
document.documentElement.addEventListener('pointerleave', resetTilt);
window.addEventListener('blur', resetTilt);
syncMotion();
if (import.meta.hot) import.meta.hot.dispose(() => {
  resetTilt();
  motion.removeEventListener('change', syncMotion);
  document.removeEventListener('pointermove', moveCard);
  document.documentElement.removeEventListener('pointerleave', resetTilt);
  window.removeEventListener('blur', resetTilt);
});
export {};
