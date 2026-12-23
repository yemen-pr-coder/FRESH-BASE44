import { Suspense, lazy, useEffect, useState } from "react";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { ThemeProvider } from "next-themes";
import { DirectionProvider } from "@radix-ui/react-direction";
import { AuthProvider } from "@/lib/AuthContext";
import { PreferencesProvider } from "@/lib/preferencesContext";
import { CartProvider } from "@/lib/cartContext";
import { FavoritesProvider } from "@/lib/favoritesContext";
import { OrdersProvider } from "@/lib/ordersContext";
import { CheckoutProvider } from "@/lib/checkoutContext";
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
} from "@/lib/seo";
import { getPublicSupabaseStorageConfig } from "@/lib/mediaUrl";
import { initOptionalObservability } from "@/lib/observability";
import appCss from "@/index.css?url";

const LazyToaster = lazy(() =>
  import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })),
);

export const Route = createRootRoute({
  // Per-page <title>/meta come from each route's head(); this is the shared base.
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: SITE_DEFAULT_TITLE },
      { name: "description", content: SITE_DEFAULT_DESCRIPTION },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "ar_SA" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { "script:ld+json": buildOrganizationJsonLd() },
      { "script:ld+json": buildWebsiteJsonLd() },
    ],
    // No icon link: the platform adds the app's logo when serving.
    // Fonts load with preconnect + display=swap so text paints immediately.
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      ...(getPublicSupabaseStorageConfig().configured
        ? [
            {
              rel: "preconnect",
              href: getPublicSupabaseStorageConfig().url,
              crossOrigin: "anonymous",
            },
          ]
        : []),
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap",
      },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: RootComponent,
});

function RootComponent() {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
    initOptionalObservability();
  }, []);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="fresh_theme"
    >
      {/* Radix menus/selects align with `start`/`end`; this must match the
          document direction declared on <html> above. */}
      <DirectionProvider dir="rtl">
      <AuthProvider>
        <PreferencesProvider>
        <CartProvider>
          <FavoritesProvider>
            <OrdersProvider>
              <CheckoutProvider>
                <Outlet />
                {hydrated && (
                  <Suspense fallback={null}>
                    <LazyToaster />
                  </Suspense>
                )}
              </CheckoutProvider>
            </OrdersProvider>
          </FavoritesProvider>
        </CartProvider>
        </PreferencesProvider>
      </AuthProvider>
      </DirectionProvider>
    </ThemeProvider>
  );
}

// The document. There is no index.html: the server renders <html> from here.
function RootDocument({ children }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      {/* data-react-root: the builder's preview bridge looks for #root and falls back to this. */}
      <body data-react-root="true">
        {children}
        <Scripts />
      </body>
    </html>
  );
}