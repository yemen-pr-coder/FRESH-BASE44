-- ============================================================================
-- FRESH E-Commerce — Additive Production SQL Changes for Supabase SQL Editor
-- Safe / Idempotent / Non-Destructive (Zero DROP / Zero TRUNCATE / Zero DELETE)
-- ============================================================================
-- Instructions:
--   1. Create a fresh backup / snapshot in Supabase Dashboard before running.
--   2. Execute Step 1 + Step 2 in Supabase SQL Editor BEFORE deploying updated app code.
--   3. Verify output of Step 3 verification queries.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: Ensure earlier migrations (0003 rate_limits & 0004 password_reset_tokens)
--         are present if they were not already executed via drizzle-kit migrate.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."rate_limits" (
  "key" varchar(192) PRIMARY KEY NOT NULL,
  "count" integer DEFAULT 1 NOT NULL,
  "reset_at" timestamp with time zone NOT NULL,
  CONSTRAINT "chk_rate_limits_count_positive" CHECK ("count" >= 1)
);

CREATE INDEX IF NOT EXISTS "idx_rate_limits_reset_at"
  ON "public"."rate_limits" USING btree ("reset_at");

ALTER TABLE "public"."rate_limits" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."rate_limits" FROM anon;
REVOKE ALL ON TABLE "public"."rate_limits" FROM authenticated;

CREATE TABLE IF NOT EXISTS "public"."password_reset_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "token_hash" varchar(128) NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "uidx_password_reset_tokens_hash"
  ON "public"."password_reset_tokens" USING btree ("token_hash");
CREATE INDEX IF NOT EXISTS "idx_password_reset_tokens_user"
  ON "public"."password_reset_tokens" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "idx_password_reset_tokens_expires"
  ON "public"."password_reset_tokens" USING btree ("expires_at");

ALTER TABLE "public"."password_reset_tokens" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."password_reset_tokens" FROM anon;
REVOKE ALL ON TABLE "public"."password_reset_tokens" FROM authenticated;

-- ----------------------------------------------------------------------------
-- STEP 2: Migration 0005 — COD Collector Tracking + Fresh Return Inspection
--         Adds nullable/defaulted tracking columns on public.orders.
-- ----------------------------------------------------------------------------
ALTER TABLE "public"."orders"
  ADD COLUMN IF NOT EXISTS "cod_collected_by" uuid,
  ADD COLUMN IF NOT EXISTS "cod_collected_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "cod_collected_amount" bigint,
  ADD COLUMN IF NOT EXISTS "return_inspection_status" varchar(32),
  ADD COLUMN IF NOT EXISTS "return_inspected_by" uuid,
  ADD COLUMN IF NOT EXISTS "return_inspected_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "return_inspection_notes" text DEFAULT '' NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_cod_collected_by_users_id_fk'
  ) THEN
    ALTER TABLE "public"."orders"
      ADD CONSTRAINT "orders_cod_collected_by_users_id_fk"
      FOREIGN KEY ("cod_collected_by") REFERENCES "public"."users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_return_inspected_by_users_id_fk'
  ) THEN
    ALTER TABLE "public"."orders"
      ADD CONSTRAINT "orders_return_inspected_by_users_id_fk"
      FOREIGN KEY ("return_inspected_by") REFERENCES "public"."users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_cod_collected_nonneg'
  ) THEN
    ALTER TABLE "public"."orders"
      ADD CONSTRAINT "chk_orders_cod_collected_nonneg"
      CHECK ("cod_collected_amount" IS NULL OR "cod_collected_amount" >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_orders_return_inspection"
  ON "public"."orders" USING btree ("return_inspection_status");

-- Backfill existing returned orders (if any) into inspection_pending unless already restored
UPDATE "public"."orders"
SET "return_inspection_status" = CASE
  WHEN "stock_deducted" = false THEN 'restock_approved'
  ELSE 'inspection_pending'
END
WHERE "status" = 'returned'
  AND "return_inspection_status" IS NULL;

-- Ensure strict RLS & revoked public access on orders
ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."orders" FROM anon;
REVOKE ALL ON TABLE "public"."orders" FROM authenticated;

COMMIT;

-- ----------------------------------------------------------------------------
-- STEP 3: Verification Queries (Run after COMMIT to confirm success)
-- ----------------------------------------------------------------------------
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'orders'
  AND column_name IN (
    'cod_collected_by',
    'cod_collected_at',
    'cod_collected_amount',
    'return_inspection_status',
    'return_inspected_by',
    'return_inspected_at',
    'return_inspection_notes'
  )
ORDER BY column_name;

SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'rate_limits', 'password_reset_tokens')
ORDER BY tablename;

-- ----------------------------------------------------------------------------
-- OPTIONAL ROLLBACK (DO NOT RUN UNLESS REVERTING DEPLOYMENT)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP INDEX IF EXISTS "public"."idx_orders_return_inspection";
-- ALTER TABLE "public"."orders"
--   DROP CONSTRAINT IF EXISTS "chk_orders_cod_collected_nonneg",
--   DROP CONSTRAINT IF EXISTS "orders_return_inspected_by_users_id_fk",
--   DROP CONSTRAINT IF EXISTS "orders_cod_collected_by_users_id_fk",
--   DROP COLUMN IF EXISTS "return_inspection_notes",
--   DROP COLUMN IF EXISTS "return_inspected_at",
--   DROP COLUMN IF EXISTS "return_inspected_by",
--   DROP COLUMN IF EXISTS "return_inspection_status",
--   DROP COLUMN IF EXISTS "cod_collected_amount",
--   DROP COLUMN IF EXISTS "cod_collected_at",
--   DROP COLUMN IF EXISTS "cod_collected_by";
-- COMMIT;
