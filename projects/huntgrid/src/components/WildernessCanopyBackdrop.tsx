import { useEffect, useRef, useState } from 'react';

interface FireflyMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  speed: number;
  isGold: boolean;
}

export interface WildernessCanopyBackdropProps {
  imageSrc?: string;
  variant?: 'hero' | 'header';
}

export function WildernessCanopyBackdrop({
  imageSrc = './assets/wilderness-hero.jpg',
  variant = 'hero',
}: WildernessCanopyBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (variant !== 'hero') return;
    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (motionQuery?.matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth || window.innerWidth;
      height = parent.clientHeight || 280;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const moteCount = 26;
    const motes: FireflyMote[] = Array.from({ length: moteCount }, (_, idx) => ({
      x: Math.random() * (width || 1200),
      y: Math.random() * (height || 260),
      vx: (Math.random() - 0.35) * 0.28,
      vy: -(0.12 + Math.random() * 0.26),
      radius: 1.4 + Math.random() * 2.1,
      phase: Math.random() * Math.PI * 2,
      speed: 0.014 + Math.random() * 0.018,
      isGold: idx % 3 === 0,
    }));

    const renderFrame = () => {
      if (document.hidden) {
        animId = window.requestAnimationFrame(renderFrame);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      for (const mote of motes) {
        mote.x += mote.vx;
        mote.y += mote.vy;
        mote.phase += mote.speed;

        if (mote.y < -12) mote.y = height + 12;
        if (mote.x < -12) mote.x = width + 12;
        if (mote.x > width + 12) mote.x = -12;

        const alpha = 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(mote.phase));
        const glowRadius = mote.radius * 4.5;

        const grad = ctx.createRadialGradient(
          mote.x,
          mote.y,
          0,
          mote.x,
          mote.y,
          glowRadius
        );
        if (mote.isGold) {
          grad.addColorStop(0, `rgba(255, 224, 130, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(255, 209, 102, ${(alpha * 0.38).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
        } else {
          grad.addColorStop(0, `rgba(58, 242, 168, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(58, 242, 168, ${(alpha * 0.34).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(58, 242, 168, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      animId = window.requestAnimationFrame(renderFrame);
    };

    animId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(animId);
    };
  }, [variant]);

  return (
    <div className="wilderness-hero-backdrop" aria-hidden="true">
      {!imgFailed && (
        <img
          src={imageSrc}
          alt=""
          className={
            variant === 'hero'
              ? 'wilderness-hero-photo'
              : 'wilderness-ridge-photo'
          }
          onError={() => setImgFailed(true)}
        />
      )}
      <div
        className={
          variant === 'hero'
            ? 'wilderness-twilight-scrim'
            : 'wilderness-header-scrim'
        }
      />
      {variant === 'hero' && (
        <>
          <div className="wilderness-mist-1" />
          <div className="wilderness-mist-2" />
          <div className="tracker-optic-sweep" />
          <canvas ref={canvasRef} className="wilderness-motes-canvas" />
        </>
      )}
    </div>
  );
}
