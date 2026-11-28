'use client';

import { useEffect, type RefObject } from 'react';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';

/**
 * Drives subtle, damped pointer parallax via CSS custom properties (`--px`, `--py`
 * in [-1, 1]) without triggering React re-renders. Automatically disabled on
 * touch-only devices and under prefers-reduced-motion, and stops its RAF loop
 * once settled.
 */
export function useSubtleParallax(ref: RefObject<HTMLElement | null>): void {
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (reducedMotion || !window.matchMedia('(pointer: fine)').matches) {
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');
      return;
    }

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = 0;

    const animate = () => {
      const dx = targetX - currentX;
      const dy = targetY - currentY;

      if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
        currentX = targetX;
        currentY = targetY;
        el.style.setProperty('--px', currentX.toFixed(4));
        el.style.setProperty('--py', currentY.toFixed(4));
        rafId = 0;
        return;
      }

      currentX += dx * 0.055;
      currentY += dy * 0.055;
      el.style.setProperty('--px', currentX.toFixed(4));
      el.style.setProperty('--py', currentY.toFixed(4));
      rafId = window.requestAnimationFrame(animate);
    };

    const kick = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      targetX = Math.max(-1, Math.min(1, nx));
      targetY = Math.max(-1, Math.min(1, ny));
      kick();
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
      kick();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onPointerLeave);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [ref, reducedMotion]);
}
