'use client';

import { useEffect, useRef } from 'react';
import type { SeasonTheme } from '@/lib/season-theme';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';

interface AtmosphereProps {
  kind: SeasonTheme['atmosphere'];
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  width: number;
  plane: number;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  sway: number;
  alpha: number;
  soft: boolean;
}

interface GlowMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

/** Deterministic PRNG so initial particles frame identically on reduced-motion renders. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Layered canvas + CSS ambient atmosphere tuned to each Seattle weather plate.
 * Renders a single static frame under prefers-reduced-motion and pauses when
 * the tab is hidden to conserve battery.
 */
export function Atmosphere({ kind }: AtmosphereProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTime = performance.now();

    const rand = mulberry32(
      kind === 'rain' ? 104729 : kind === 'snow' ? 224737 : kind === 'alpenglow' ? 350377 : 479909
    );

    const rainDrops: RainDrop[] = [];
    const snowFlakes: SnowFlake[] = [];
    const motes: GlowMote[] = [];

    const seedParticles = () => {
      rainDrops.length = 0;
      snowFlakes.length = 0;
      motes.length = 0;

      const areaScale = Math.min(1.3, Math.max(0.55, (width * height) / (1280 * 800)));

      if (kind === 'rain') {
        const count = Math.round(92 * areaScale);
        for (let i = 0; i < count; i += 1) {
          const plane = rand();
          rainDrops.push({
            x: rand() * (width + 240) - 80,
            y: rand() * height,
            len: 18 + plane * 44,
            speed: 440 + plane * 620,
            alpha: 0.08 + plane * 0.2,
            width: 0.65 + plane * 0.9,
            plane,
          });
        }
      } else if (kind === 'snow') {
        const count = Math.round(78 * areaScale);
        for (let i = 0; i < count; i += 1) {
          const depth = rand();
          const soft = depth > 0.84;
          snowFlakes.push({
            x: rand() * width,
            y: rand() * height,
            r: soft ? 3.2 + rand() * 3.4 : 0.9 + depth * 2.1,
            vy: 16 + depth * 42,
            vx: 6 + depth * 12,
            phase: rand() * Math.PI * 2,
            sway: 10 + depth * 20,
            alpha: soft ? 0.22 + rand() * 0.16 : 0.35 + depth * 0.45,
            soft,
          });
        }
      } else {
        const count = Math.round((kind === 'alpenglow' ? 28 : 22) * areaScale);
        for (let i = 0; i < count; i += 1) {
          motes.push({
            x: rand() * width,
            y: rand() * height,
            r: kind === 'alpenglow' ? 1.2 + rand() * 2.6 : 1.4 + rand() * 2.4,
            vx: (kind === 'alpenglow' ? -4 : 6) + (rand() - 0.5) * 6,
            vy: kind === 'alpenglow' ? -3 - rand() * 5 : -1.5 + rand() * 3,
            phase: rand() * Math.PI * 2,
            alpha: kind === 'alpenglow' ? 0.12 + rand() * 0.2 : 0.07 + rand() * 0.12,
          });
        }
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedParticles();
    };

    const drawFrame = (now: number, dt: number) => {
      ctx.clearRect(0, 0, width, height);

      if (kind === 'rain') {
        // Slant matches the real PNW rain footage (falling upper-right to lower-left, ~14 deg)
        const slopeX = -0.25;
        ctx.lineCap = 'round';
        for (const drop of rainDrops) {
          if (dt > 0) {
            drop.y += drop.speed * dt;
            drop.x += drop.speed * slopeX * dt;
            if (drop.y > height + drop.len) {
              drop.y = -drop.len - rand() * 40;
              drop.x = rand() * (width + 260) - 40;
            } else if (drop.x < -100) {
              drop.x = width + 80;
            }
          }
          ctx.strokeStyle = `rgba(214, 240, 238, ${drop.alpha})`;
          ctx.lineWidth = drop.width;
          ctx.beginPath();
          ctx.moveTo(drop.x, drop.y);
          ctx.lineTo(drop.x + drop.len * slopeX, drop.y + drop.len);
          ctx.stroke();
        }
      } else if (kind === 'snow') {
        const t = now * 0.001;
        for (const flake of snowFlakes) {
          if (dt > 0) {
            flake.y += flake.vy * dt;
            flake.x += (flake.vx + Math.sin(t * 0.8 + flake.phase) * flake.sway) * dt;
            if (flake.y > height + flake.r * 2) {
              flake.y = -flake.r * 2;
              flake.x = rand() * width;
            }
            if (flake.x > width + flake.r * 2) flake.x = -flake.r * 2;
            if (flake.x < -flake.r * 2) flake.x = width + flake.r * 2;
          }

          if (flake.soft) {
            const grad = ctx.createRadialGradient(
              flake.x,
              flake.y,
              0,
              flake.x,
              flake.y,
              flake.r * 1.8
            );
            grad.addColorStop(0, `rgba(240, 247, 255, ${flake.alpha})`);
            grad.addColorStop(1, 'rgba(240, 247, 255, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(flake.x, flake.y, flake.r * 1.8, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = `rgba(242, 248, 255, ${flake.alpha})`;
            ctx.beginPath();
            ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        const t = now * 0.0007;
        const rgb = kind === 'alpenglow' ? '255, 224, 174' : '216, 228, 238';
        for (const mote of motes) {
          if (dt > 0) {
            mote.x += mote.vx * dt;
            mote.y += mote.vy * dt;
            if (mote.x < -12) mote.x = width + 12;
            if (mote.x > width + 12) mote.x = -12;
            if (mote.y < -12) mote.y = height + 12;
            if (mote.y > height + 12) mote.y = -12;
          }
          const pulse = 0.65 + 0.35 * Math.sin(t + mote.phase);
          const a = mote.alpha * pulse;
          const grad = ctx.createRadialGradient(mote.x, mote.y, 0, mote.x, mote.y, mote.r * 2.4);
          grad.addColorStop(0, `rgba(${rgb}, ${a})`);
          grad.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(mote.x, mote.y, mote.r * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    resize();
    drawFrame(lastTime, 0);

    const onResize = () => {
      resize();
      if (reducedMotion) {
        drawFrame(performance.now(), 0);
      }
    };
    window.addEventListener('resize', onResize);

    if (reducedMotion) {
      return () => {
        window.removeEventListener('resize', onResize);
      };
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      if (document.visibilityState === 'visible') {
        drawFrame(now, dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    // Yield briefly after mount so headline and metrics paint get full main-thread priority.
    const startTimer = window.setTimeout(() => {
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    }, 120);

    return () => {
      window.clearTimeout(startTimer);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [kind, reducedMotion]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {kind === 'alpenglow' && (
        <>
          <div className="atmo-alpenglow" />
          <div className="atmo-sunshafts" />
        </>
      )}
      {kind === 'haze' && (
        <>
          <div className="atmo-haze atmo-haze--far" />
          <div className="atmo-haze atmo-haze--near" />
        </>
      )}
      {kind === 'rain' && <div className="atmo-rain-mist" />}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" aria-hidden="true" />
    </div>
  );
}
