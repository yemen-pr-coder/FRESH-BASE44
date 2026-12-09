import { useEffect, useState } from "react";

export function Image({ src, alt = "", onError, fallbackSrc, ...props }) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [retried, setRetried] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setRetried(false);
  }, [src]);

  const handleError = (e) => {
    if (!retried && src) {
      setRetried(true);
      const sep = src.includes("?") ? "&" : "?";
      setCurrentSrc(`${src}${sep}retry=1`);
      return;
    }
    if (fallbackSrc && currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
      return;
    }
    onError?.(e);
  };

  if (!currentSrc) {
    return null;
  }

  return <img src={currentSrc} alt={alt} onError={handleError} {...props} />;
}
