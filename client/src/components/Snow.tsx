import { useEffect, useRef } from 'react';

export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let levels: number[] = [];
    let timer = 0;
    let visible = false;
    function draw() {
      ctx!.clearRect(0, 0, canvas!.width, 16);
      ctx!.beginPath();
      ctx!.moveTo(0, 16);
      levels.forEach((h, i) => ctx!.lineTo(i * 4, 16 - h));
      ctx!.lineTo(canvas!.width, 16);
      ctx!.fillStyle = '#f5fffe';
      ctx!.fill();
    }
    function settle() {
      levels = levels.map((h, i) => Math.min(h + .28, 9 + 2*Math.sin(i*.14) + 1.6*Math.cos(i*.38) + Math.sin(i*.81)));
      draw();
    }
    function sync() {
      clearInterval(timer);
      if (visible && !document.hidden && !motion.matches) timer = window.setInterval(settle, 650);
    }
    function sweep(event: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      if (motion.matches || event.clientY < box.top - 25 || event.clientY > box.bottom + 4) return;
      const x = event.clientX - box.left;
      levels.forEach((h, i) => {
        const distance = Math.abs(i*4 - x);
        if (distance < 52) levels[i] = h * Math.max(0, (distance - 30)/22);
      });
      draw();
    }
    const resize = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth;
      levels = Array.from({length: Math.ceil(canvas.width/4)+1}, (_,i) => levels[i] ?? 2 + Math.sin(i*.21));
      draw();
    });
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    resize.observe(canvas);
    observer.observe(host);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    host.addEventListener('pointermove', sweep);
    host.addEventListener('pointerdown', sweep);
    return () => {
      clearInterval(timer);
      resize.disconnect();
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      host.removeEventListener('pointermove', sweep);
      host.removeEventListener('pointerdown', sweep);
    };
  }, []);
  return <div className="hero-snow" aria-hidden="true">
    {Array.from({length:15},(_,i)=><i key={i} style={{left:((i*37+3)%100)+'%',animationDelay:-(i*3.7%13)+'s',animationDuration:(13+i%6)+'s'}}/>)}
    <canvas ref={ref} height={16}/>
  </div>;
}
