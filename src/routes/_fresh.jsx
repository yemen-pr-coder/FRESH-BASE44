import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/fresh/AppLayout";
import { DemoAuthProvider } from "@/lib/demoAuthContext";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";

function FreshStorefrontShell() {
  const { storeSettings } = Route.useLoaderData();
  return (
    <DemoAuthProvider>
      <AppLayout storeSettings={storeSettings} />
    </DemoAuthProvider>
  );
}

export const Route = createFileRoute("/_fresh")({
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
  component: FreshStorefrontShell,
});
