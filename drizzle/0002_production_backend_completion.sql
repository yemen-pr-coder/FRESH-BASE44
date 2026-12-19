CREATE TABLE "payment_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" varchar(32) NOT NULL,
	"event_id" varchar(160) NOT NULL,
	"order_id" uuid,
	"status" varchar(64) NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(120) NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"badge" varchar(64) DEFAULT 'عرض' NOT NULL,
	"image" text DEFAULT '' NOT NULL,
	"discount_percent" integer DEFAULT 0 NOT NULL,
	"start_date" date,
	"end_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_promotions_discount_range" CHECK ("promotions"."discount_percent" >= 0 AND "promotions"."discount_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"order_id" uuid,
	"type" varchar(32) NOT NULL,
	"quantity_change" numeric(10, 3) NOT NULL,
	"stock_before" numeric(10, 3),
	"stock_after" numeric(10, 3),
	"reason" text DEFAULT '' NOT NULL,
	"actor" varchar(128) DEFAULT 'system' NOT NULL,
	"idempotency_key" varchar(128),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "emoji" varchar(16) DEFAULT '🧺' NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "product_name" varchar(200) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unit_label" varchar(64) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "final_weight" numeric(10, 3);--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "substitute_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "customer_approved_substitution" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "code" varchar(32) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_name" varchar(160) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_phone" varchar(32) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "address_label" varchar(160) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "address_details" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "city" varchar(120) DEFAULT 'الرياض' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "subtotal_halalas" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount_amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_method_id" varchar(32) DEFAULT 'cash' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_status" varchar(32) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_provider" varchar(32);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_ref" varchar(160);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "final_weight_kg" numeric(10, 3);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "substitution_approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "substitution_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stock_deducted" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "name_en" varchar(200) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sale_price_in_halalas" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "image" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "images" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "variant_images" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "unit" varchar(24) DEFAULT 'kg' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "unit_label" varchar(64) DEFAULT 'الكيلو' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "min_qty" numeric(10, 3) DEFAULT '0.500' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "max_qty" numeric(10, 3) DEFAULT '50.000' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "step" numeric(10, 3) DEFAULT '0.500' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "expiry_date" date;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "store_name" varchar(120) DEFAULT 'FRESH' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "logo" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "phone" varchar(40) DEFAULT '920000000' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "email" varchar(160) DEFAULT 'support@fresh.sa' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "address_line" text DEFAULT 'الرياض، المملكة العربية السعودية' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "opening_hours" varchar(160) DEFAULT '٨ص – ١٢م يومياً' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "min_order_halalas" bigint DEFAULT 2000 NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "free_delivery_over_halalas" bigint DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uidx_payment_webhook_provider_event" ON "payment_webhook_events" USING btree ("provider","event_id");--> statement-breakpoint
CREATE INDEX "idx_payment_webhook_order" ON "payment_webhook_events" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_promotions_active_created" ON "promotions" USING btree ("is_active","created_at");--> statement-breakpoint
CREATE INDEX "idx_stock_movements_product_created" ON "stock_movements" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_stock_movements_order" ON "stock_movements" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_categories_sort" ON "categories" USING btree ("sort_order","name");--> statement-breakpoint
CREATE INDEX "idx_orders_code" ON "orders" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_products_sort" ON "products" USING btree ("sort_order","name");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_subtotal_nonneg" CHECK ("orders"."subtotal_halalas" >= 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_discount_nonneg" CHECK ("orders"."discount_amount" >= 0);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "chk_products_sale_price_positive" CHECK ("products"."sale_price_in_halalas" IS NULL OR "products"."sale_price_in_halalas" > 0);--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "chk_store_settings_min_order_nonneg" CHECK ("store_settings"."min_order_halalas" >= 0);--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "chk_store_settings_free_delivery_nonneg" CHECK ("store_settings"."free_delivery_over_halalas" >= 0);--> statement-breakpoint
ALTER TABLE "public"."promotions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."stock_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."payment_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "public"."promotions",
      "public"."stock_movements",
      "public"."payment_webhook_events"
    FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      "public"."promotions",
      "public"."stock_movements",
      "public"."payment_webhook_events"
    FROM authenticated;
  END IF;
END
$$;