import { useEffect, useState } from "react";

/**
 * SSR-safe media query hook. Returns `defaultMatches` during SSR/initial
 * render to keep server and first client render aligned, then syncs on mount.
 */
export function useMediaQuery(query, defaultMatches = false) {
  const [matches, setMatches] = useState(defaultMatches);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const media = window.matchMedia(query);
    setMatches(media.matches);

    const onChange = (event) => setMatches(event.matches);
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, [query]);

  return matches;
}
