import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "next-themes";
import { DirectionProvider } from "@radix-ui/react-direction";
import { AuthProvider } from "@/lib/AuthContext";
import { PreferencesProvider } from "@/lib/preferencesContext";
import { CartProvider } from "@/lib/cartContext";
import { FavoritesProvider } from "@/lib/favoritesContext";
import { DemoAuthProvider } from "@/lib/demoAuthContext";
import { OrdersProvider } from "@/lib/ordersContext";
import { CheckoutProvider } from "@/lib/checkoutContext";
import { Base44Scripts } from "base44:document";
import appCss from "@/index.css?url";

export const Route = createRootRoute({
  // Per-page <title>/meta come from each route's head(); this is the shared base.
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "FRESH — توصيل فواكه وخضروات طازجة" },
      { name: "description", content: "FRESH: تطبيق توصيل الفواكه والخضروات والورقيات الطازجة في السعودية." },
    ],
    // No icon link: the platform adds the app's logo when serving.
    // Fonts load with preconnect + display=swap so text paints immediately.
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap",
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
        <DemoAuthProvider>
        <CartProvider>
          <FavoritesProvider>
            <OrdersProvider>
              <CheckoutProvider>
                <Outlet />
                <Toaster />
              </CheckoutProvider>
            </OrdersProvider>
          </FavoritesProvider>
        </CartProvider>
        </DemoAuthProvider>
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
        <Base44Scripts />
        <Scripts />
      </body>
    </html>
  );
}