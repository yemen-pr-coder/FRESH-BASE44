import { Outlet, useLocation } from "@tanstack/react-router";
import { AppHeader } from "./AppHeader";
import { AppFooter } from "./AppFooter";
import { BottomNav } from "./BottomNav";

export function AppLayout() {
  const location = useLocation();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-wide flex-1 px-4 pb-8 md:px-6">
        {/* Route transition in pure CSS (no animation library) and it respects
            prefers-reduced-motion through the global rule in index.css. */}
        <div key={location.pathname} className="animate-page-in">
          <Outlet />
        </div>
      </main>
      <AppFooter />
      <BottomNav />
    </div>
  );
}