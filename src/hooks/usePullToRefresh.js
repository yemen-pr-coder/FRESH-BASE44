import { useEffect, useRef, useState } from "react";

const TRIGGER_PX = 60;

/**
 * Pull-to-refresh for touch devices. Attaches passive touch listeners to the
 * window and reports the current pull distance + refreshing state. Desktop
 * (no touch events) is a no-op, so existing web behaviour is unaffected.
 *
 * @param {() => void | Promise<void>} onRefresh Called when the user pulls down
 *   past TRIGGER_PX and releases.
 * @returns {{ pull: number, refreshing: boolean }}
 */
export function usePullToRefresh(onRefresh) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startY = useRef(null);
  const pulling = useRef(false);
  const pullValue = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const isAtTop = () => window.scrollY <= 0;

    const onTouchStart = (e) => {
      if (isAtTop() && !refreshingRef.current) {
        startY.current = e.touches[0].clientY;
        pulling.current = true;
      }
    };

    const onTouchMove = (e) => {
      if (!pulling.current || startY.current === null) return;
      const delta = e.touches[0].clientY - startY.current;
      if (delta > 0 && isAtTop()) {
        pullValue.current = delta;
        setPull(delta);
      }
    };

    const onTouchEnd = () => {
      if (!pulling.current) return;
      pulling.current = false;
      startY.current = null;
      const exceeded = pullValue.current > TRIGGER_PX;
      pullValue.current = 0;
      setPull(0);
      if (exceeded && !refreshingRef.current) {
        refreshingRef.current = true;
        setRefreshing(true);
        Promise.resolve(onRefreshRef.current?.())
          .catch(() => {})
          .finally(() => {
            refreshingRef.current = false;
            setRefreshing(false);
          });
      }
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  return { pull, refreshing };
}