-- Additive, idempotent migration for perishable return inspection & COD collector tracking.
-- Safe to apply on live databases without locking or removing existing data.

ALTER TABLE "public"."orders"
  ADD COLUMN IF NOT EXISTS "cod_collected_by" uuid,
  ADD COLUMN IF NOT EXISTS "cod_collected_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "cod_collected_amount" bigint,
  ADD COLUMN IF NOT EXISTS "return_inspection_status" varchar(32),
  ADD COLUMN IF NOT EXISTS "return_inspected_by" uuid,
  ADD COLUMN IF NOT EXISTS "return_inspected_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "return_inspection_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint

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
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_orders_return_inspection"
  ON "public"."orders" USING btree ("return_inspection_status");--> statement-breakpoint

-- Re-assert strict RLS posture on orders & ensure anon/authenticated remain revoked
ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."orders" FROM anon;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."orders" FROM authenticated;
