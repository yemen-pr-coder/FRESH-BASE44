import { cn } from "@/lib/utils";

/**
 * Bespoke lightweight SVG emblem for FRESH (fruit silhouette + fresh leaf + harvest highlight).
 */
export function BrandLogo({ className, size = 40 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" className="fill-brand" />
      {/* Fruit body */}
      <path
        d="M20 13.5C14.8 13.5 11.2 17.3 11.2 22.3C11.2 27.6 15.1 31.5 20 31.5C24.9 31.5 28.8 27.6 28.8 22.3C28.8 17.3 25.2 13.5 20 13.5Z"
        fill="#3D8B63"
      />
      {/* Harvest highlight arc */}
      <path
        d="M15.4 18.2C14.3 19.7 13.9 21.8 14.3 23.7"
        stroke="#F8F7F1"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Botanical leaf */}
      <path
        d="M20.2 13.6C20.2 9.6 23.4 7.4 27.2 7.8C27.1 11.3 24.4 13.8 20.2 13.6Z"
        fill="#DC9122"
      />
      <path
        d="M20 14V11.2"
        stroke="#F8F7F1"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
