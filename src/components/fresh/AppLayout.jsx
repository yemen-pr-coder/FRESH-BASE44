import { Outlet } from "@tanstack/react-router";
import { AppHeader } from "./AppHeader";
import { AppFooter } from "./AppFooter";
import { BottomNav } from "./BottomNav";

export function AppLayout({ storeSettings } = {}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-wide flex-1 px-4 pb-8 md:px-6">
        <Outlet />
      </main>
      <AppFooter storeSettings={storeSettings} />
      <BottomNav />
    </div>
  );
}