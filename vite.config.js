import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// Every runtime dependency is bundled at startup, for the browser and the SSR worker: one first imported
// mid-session makes Vite re-bundle, and a page rendered meanwhile on the server loads a second React.
// Not listed: React itself, the TanStack Start/Router framework (its plugin bundles it) and build-time plugins.
const NOT_PREBUNDLED = new Set([
  "react",
  "react-dom",
  "@tanstack/react-start",
  "@tanstack/react-router",
  "nitro",
  "tailwindcss-animate",
  "drizzle-orm",
  "postgres",
  "drizzle-kit",
  "tsx",
  "typescript",
  "typescript-eslint",
  "vitest",
]);
const CLIENT_EXCLUDED_DEPS = [
  "drizzle-orm",
  "drizzle-orm/pg-core",
  "drizzle-orm/postgres-js",
  "postgres",
  "vitest",
];
const EXTRA_PREBUNDLED_DEPS = ["@radix-ui/react-direction"];
const { dependencies } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const PREBUNDLE = [
  ...Object.keys(dependencies).filter((name) => !NOT_PREBUNDLED.has(name)),
  ...EXTRA_PREBUNDLED_DEPS,
];
const CLIENT_PREBUNDLE = [
  ...PREBUNDLE,
  "react",
  "react-dom",
  "react-dom/client",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "@tanstack/react-start > @tanstack/react-router > @tanstack/react-store",
];

export default defineConfig(({ command }) => ({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    warmup: {
      clientFiles: [
        "./src/client.jsx",
        "./src/router.jsx",
        "./src/routes/__root.jsx",
        "./src/routes/_fresh/index.jsx",
      ],
      ssrFiles: [
        "./src/routes/__root.jsx",
        "./src/routes/_fresh.jsx",
        "./src/routes/_fresh/index.jsx",
      ],
    },
  },
  optimizeDeps: {
    entries: ["src/client.jsx", "src/router.jsx"],
    include: CLIENT_PREBUNDLE,
    exclude: CLIENT_EXCLUDED_DEPS,
  },
  environments: { ssr: { optimizeDeps: { include: PREBUNDLE } } },
  plugins: [
    // TanStack Start SSR + File-based routing (يجب أن يسبق Nitro و React).
    // In dev mode, disable route component auto-splitting (?tsr-split=component)
    // so SSR hydration does not issue fragile lazy dynamic imports against the dev server.
    // Production builds keep full route code splitting enabled.
    tanstackStart({
      srcDirectory: "src",
      ...(command === "build"
        ? {}
        : {
            router: {
              codeSplittingOptions: {
                defaultBehavior: [],
              },
            },
          }),
    }),
    // Nitro مع Preset Vercel لتوليد Build Output API v3 (.vercel/output) تلقائياً.
    nitro({
      preset: "vercel",
      vercel: {
        functions: {
          maxDuration: 30,
        },
      },
    }),
    // محول React JSX الرسمي.
    react(),
  ],
}));
