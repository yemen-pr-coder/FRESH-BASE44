import { useRef } from "react";

const NOOP = () => {};

/**
 * Lightweight no-overhead card ref hook kept for backward-compatible exports.
 * Card hover elevation now runs purely on composited CSS transforms without
 * pointer-move layout reads or permanent GPU layer allocation.
 */
export function useCardTilt(_maxDeg = 0) {
  const ref = useRef(null);
  return { ref, onPointerMove: NOOP, onPointerLeave: NOOP };
}
