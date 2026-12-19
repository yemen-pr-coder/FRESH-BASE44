import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/fresh/AppLayout";
import { DemoAuthProvider } from "@/lib/demoAuthContext";

function FreshStorefrontShell() {
  return (
    <DemoAuthProvider>
      <AppLayout />
    </DemoAuthProvider>
  );
}

export const Route = createFileRoute("/_fresh")({
  component: FreshStorefrontShell,
});
