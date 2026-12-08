import { Outlet, useLocation } from "@tanstack/react-router";
import { AppHeader } from "./AppHeader";
import { BottomNav } from "./BottomNav";

export function AppLayout() {
  const location = useLocation();
  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto min-h-[calc(100vh-64px)] w-full max-w-wide px-4 pb-28 md:px-6 md:pb-16">
        {/* Route transition in pure CSS (no animation library) and it respects
            prefers-reduced-motion through the global rule in index.css. */}
        <div key={location.pathname} className="animate-page-in">
          <Outlet />
        </div>
      </main>
      <BottomNav />
    </div>
  );
}