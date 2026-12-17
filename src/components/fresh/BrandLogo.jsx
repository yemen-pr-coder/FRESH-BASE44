import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Bespoke layered botanical emblem for FRESH.
 * Uses unique gradient IDs via useId() so multiple marks on a page never collide.
 */
export function BrandLogo({ className, size = 40, showWordmark = false, tone = "default" }) {
  const uid = useId().replace(/:/g, "");
  const bgGradId = `fresh-bg-${uid}`;
  const fruitGradId = `fresh-fruit-${uid}`;
  const leafGradId = `fresh-leaf-${uid}`;

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2.5", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-xs transition-transform duration-base ease-standard group-hover:scale-[1.04]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgGradId} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#166047" />
            <stop offset="55%" stopColor="#0D3F2E" />
            <stop offset="100%" stopColor="#08291E" />
          </linearGradient>
          <linearGradient id={fruitGradId} x1="15" y1="16" x2="33" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#52C484" />
            <stop offset="65%" stopColor="#268C58" />
            <stop offset="100%" stopColor="#186840" />
          </linearGradient>
          <linearGradient id={leafGradId} x1="23" y1="8" x2="35" y2="17" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#EA7A12" />
          </linearGradient>
        </defs>

        {/* Crest housing with subtle specular rim */}
        <rect x="1" y="1" width="46" height="46" rx="13" fill={`url(#${bgGradId})`} />
        <rect
          x="1.5"
          y="1.5"
          width="45"
          height="45"
          rx="12.5"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
          strokeWidth="1"
        />

        {/* Sculpted botanical fruit / citrus silhouette */}
        <path
          d="M24 15.8C17.2 15.8 12.6 20.6 12.6 27.1C12.6 33.9 17.6 38.6 24 38.6C30.4 38.6 35.4 33.9 35.4 27.1C35.4 20.6 30.8 15.8 24 15.8Z"
          fill={`url(#${fruitGradId})`}
        />

        {/* Inner specular orchard crescent */}
        <path
          d="M17.8 21.8C16.5 23.6 16.0 26.1 16.5 28.6"
          stroke="#ECFDF5"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity="0.88"
        />

        {/* Golden citrus harvest leaf */}
        <path
          d="M24.2 15.9C24.4 10.7 28.7 7.6 34.4 8.5C34.0 13.4 29.8 16.4 24.2 15.9Z"
          fill={`url(#${leafGradId})`}
        />

        {/* Leaf midrib & orchard stem */}
        <path
          d="M24 16.2C24 13.7 24.5 11.9 25.8 10.4"
          stroke="#F8FBF9"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M25.6 13.8C27.9 12.9 29.9 11.8 31.4 10.6"
          stroke="#FFF7ED"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeOpacity="0.75"
        />
      </svg>

      {showWordmark && (
        <span
          className={cn(
            "font-heading text-lg font-extrabold tracking-tight whitespace-nowrap",
            tone === "light" ? "text-brand-foreground" : "text-primary"
          )}
        >
          FRESH
        </span>
      )}
    </span>
  );
}
