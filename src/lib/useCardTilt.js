import { useCallback, useRef } from "react";

const MAX_TILT_DEG = 4.2;

/**
 * Lightweight 60fps pointer-driven 3D tilt & specular glare hook.
 * Updates CSS custom properties directly on the element (zero React re-renders),
 * and strictly no-ops on touch devices or when `prefers-reduced-motion` is enabled.
 */
export function useCardTilt(maxDeg = MAX_TILT_DEG) {
  const ref = useRef(null);
  const rafRef = useRef(0);

  const canTilt = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return (
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  };

  const onPointerMove = useCallback(
    (event) => {
      const el = ref.current;
      if (!el || event.pointerType !== "mouse" || !canTilt()) return;

      const clientX = event.clientX;
      const clientY = event.clientY;

      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      rafRef.current = window.requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
        const tiltX = ((0.5 - py) * 2 * maxDeg).toFixed(2);
        const tiltY = ((px - 0.5) * 2 * maxDeg).toFixed(2);

        el.style.setProperty("--tilt-x", `${tiltX}deg`);
        el.style.setProperty("--tilt-y", `${tiltY}deg`);
        el.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
        el.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
      });
    },
    [maxDeg],
  );

  const onPointerLeave = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "50%");
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}
