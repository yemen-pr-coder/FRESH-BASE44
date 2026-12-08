import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/fresh/AppLayout";

export const Route = createFileRoute("/_fresh")({
  ssr: false,
  component: AppLayout,
});