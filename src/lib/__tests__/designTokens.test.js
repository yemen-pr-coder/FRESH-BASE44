import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Design-system guard. Fails if a token is consumed without being defined, or if
// a light theme color is missing its dark counterpart — the two ways a design
// system silently drifts into a second, conflicting source of color.

const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
const tw = readFileSync(new URL("../../../tailwind.config.js", import.meta.url), "utf8");

const definedTokens = new Set(
  Array.from(css.matchAll(/--([a-z0-9-]+)\s*:/g)).map((m) => m[1])
);

// The .dark block body (first one in the file).
const darkBlock = (() => {
  const start = css.indexOf(".dark {");
  if (start === -1) return "";
  const end = css.indexOf("\n  }", start);
  return css.slice(start, end === -1 ? css.length : end);
})();

const darkMapped = new Set(
  Array.from(darkBlock.matchAll(/--([a-z0-9-]+)\s*:/g)).map((m) => m[1])
);

// Color tokens consumed by Tailwind as hsl(var(--token)).
const consumed = Array.from(
  new Set(Array.from(tw.matchAll(/hsl\(var\(--([a-z0-9-]+)\)\)/g)).map((m) => m[1]))
);

// Theme-dependent colors that MUST have a dark override.
const THEME_COLORS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "brand",
  "brand-foreground",
  "primary",
  "primary-hover",
  "primary-active",
  "primary-foreground",
  "action",
  "action-hover",
  "action-active",
  "action-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-hover",
  "accent-foreground",
  "success",
  "success-soft",
  "success-foreground",
  "warning",
  "warning-soft",
  "warning-foreground",
  "info",
  "info-soft",
  "info-foreground",
  "destructive",
  "destructive-soft",
  "destructive-foreground",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "border",
  "input",
  "ring",
  "focus-ring",
];

describe("design tokens — single source of truth", () => {
  it("defines every color token that Tailwind consumes", () => {
    expect(consumed.length).toBeGreaterThan(20);
    const missing = consumed.filter((t) => !definedTokens.has(t));
    expect(missing).toEqual([]);
  });

  it("defines every --d-* value referenced by the dark mapping", () => {
    const referenced = Array.from(
      new Set(
        Array.from(css.matchAll(/var\(--(d-[a-z0-9-]+)\)/g)).map((m) => m[1])
      )
    );
    expect(referenced.length).toBeGreaterThan(20);
    expect(referenced.filter((t) => !definedTokens.has(t))).toEqual([]);
  });

  it("gives every theme color a dark counterpart", () => {
    const missing = THEME_COLORS.filter((t) => !darkMapped.has(t));
    expect(missing).toEqual([]);
  });

  it("keeps state colors independent from the brand green", () => {
    // Warning and info must not be green hues, so states never read as success.
    const hue = (token) => {
      const m = css.match(new RegExp(`--${token}:\\s*(\\d+)`));
      return m ? Number(m[1]) : null;
    };
    expect(hue("warning")).toBeLessThan(90);
    expect(hue("info")).toBeGreaterThan(150);
  });

  it("exposes the documented font, radius, shadow, z-index and motion tokens", () => {
    for (const token of [
      "font-body",
      "font-heading",
      "radius",
      "shadow-sm",
      "shadow-focus",
      "z-header",
      "z-nav",
      "z-modal",
      "duration-fast",
      "container-app",
      "space-gutter",
    ]) {
      expect(definedTokens.has(token), `missing --${token}`).toBe(true);
    }
  });

  it("keeps the pre-hydration dark fallback in place", () => {
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain(":root:not(.light):not(.dark)");
  });

  it("honours reduced motion", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});