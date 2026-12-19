-- Strict Fail-Closed Row-Level Security (RLS) across all 10 FRESH tables.
-- Protects Supabase public Data API (PostgREST anon / authenticated roles)
-- while allowing trusted server-side Drizzle ORM connections (postgres / service_role)
-- to read and mutate records inside server functions and API routes.

ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."store_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."inventory_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."order_status_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- Revoke direct PostgREST privileges from Supabase public roles when present
-- (safe no-op on standalone PostgreSQL instances without anon/authenticated roles).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "public"."roles",
      "public"."users",
      "public"."store_settings",
      "public"."categories",
      "public"."products",
      "public"."inventory_batches",
      "public"."orders",
      "public"."order_items",
      "public"."order_status_history",
      "public"."audit_logs"
    FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      "public"."roles",
      "public"."users",
      "public"."store_settings",
      "public"."categories",
      "public"."products",
      "public"."inventory_batches",
      "public"."orders",
      "public"."order_items",
      "public"."order_status_history",
      "public"."audit_logs"
    FROM authenticated;
  END IF;
END
$$;