import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { lt } from "drizzle-orm";
import { captureServerException } from "@/lib/monitoring.server";

const BACKUP_BUCKET_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/i;

function verifyCronBearer(request) {
  const configured = process.env.CRON_SECRET?.trim() || "";
  if (configured.length < 16) {
    return { ok: false, status: 503, error: "CRON_NOT_CONFIGURED" };
  }
  const authHeader = request.headers.get("authorization") || "";
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) {
    return { ok: false, status: 401, error: "UNAUTHORIZED" };
  }
  const provided = authHeader.slice(prefix.length).trim();
  const a = Buffer.from(configured, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "UNAUTHORIZED" };
  }
  return { ok: true };
}

async function ensurePrivateBackupBucket(supaUrl, serviceRoleKey, bucket) {
  const checkRes = await fetch(`${supaUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
    },
  });
  if (checkRes.ok) return { ready: true, created: false };

  const createRes = await fetch(`${supaUrl}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: bucket,
      name: bucket,
      public: false,
      file_size_limit: 25 * 1024 * 1024,
      allowed_mime_types: ["application/json"],
    }),
  });
  if (!createRes.ok) {
    return { ready: false, status: createRes.status };
  }
  return { ready: true, created: true };
}

export async function runScheduledBackup(request) {
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    return Response.json({ ok: false, error: "DATABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const startedAt = Date.now();
  try {
    const { getDb } = await import("@/lib/db/index.ts");
    const schema = await import("@/lib/db/schema.ts");
    const db = getDb();

    // Prune expired transient security records as part of daily maintenance
    const now = new Date();
    const expiredCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    await Promise.all([
      db.delete(schema.rateLimits).where(lt(schema.rateLimits.resetAt, expiredCutoff)).catch(() => {}),
      db
        .delete(schema.passwordResetTokens)
        .where(lt(schema.passwordResetTokens.expiresAt, expiredCutoff))
        .catch(() => {}),
    ]);

    // Read consistent operational snapshot (explicitly excludes password_hash & reset tokens)
    const [
      rolesRows,
      settingsRows,
      categoriesRows,
      productsRows,
      batchesRows,
      promotionsRows,
      ordersRows,
      orderItemsRows,
      statusHistoryRows,
      stockMovementsRows,
      webhookEventsRows,
    ] = await Promise.all([
      db.select().from(schema.roles),
      db.select().from(schema.storeSettings),
      db.select().from(schema.categories),
      db.select().from(schema.products),
      db.select().from(schema.inventoryBatches),
      db.select().from(schema.promotions),
      db.select().from(schema.orders),
      db.select().from(schema.orderItems),
      db.select().from(schema.orderStatusHistory),
      db.select().from(schema.stockMovements),
      db.select().from(schema.paymentWebhookEvents),
    ]);

    const snapshot = {
      schemaVersion: "1.0",
      createdAt: now.toISOString(),
      excludedSensitiveTables: ["users.password_hash", "password_reset_tokens", "rate_limits"],
      tables: {
        roles: rolesRows,
        store_settings: settingsRows,
        categories: categoriesRows,
        products: productsRows,
        inventory_batches: batchesRows,
        promotions: promotionsRows,
        orders: ordersRows,
        order_items: orderItemsRows,
        order_status_history: statusHistoryRows,
        stock_movements: stockMovementsRows,
        payment_webhook_events: webhookEventsRows,
      },
    };

    const counts = Object.fromEntries(
      Object.entries(snapshot.tables).map(([table, rows]) => [table, rows.length]),
    );

    const supaUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "") || "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
    const backupBucket = process.env.SUPABASE_BACKUP_BUCKET?.trim() || "backups";
    const dateStamp = now.toISOString().replace(/[:.]/g, "-");
    const objectPath = `daily/fresh-backup-${dateStamp}.json`;

    let storageUploaded = false;
    let storageWarning = null;
    if (supaUrl && serviceRoleKey && BACKUP_BUCKET_NAME_RE.test(backupBucket)) {
      const bucketState = await ensurePrivateBackupBucket(supaUrl, serviceRoleKey, backupBucket);
      if (bucketState.ready) {
        const bodyBytes = Buffer.from(JSON.stringify(snapshot), "utf8");
        const uploadRes = await fetch(
          `${supaUrl}/storage/v1/object/${encodeURIComponent(backupBucket)}/${objectPath
            .split("/")
            .map((seg) => encodeURIComponent(seg))
            .join("/")}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${serviceRoleKey}`,
              apikey: serviceRoleKey,
              "Content-Type": "application/json",
              "x-upsert": "false",
            },
            body: bodyBytes,
          },
        );
        if (uploadRes.ok) {
          storageUploaded = true;
        } else {
          storageWarning = `BACKUP_UPLOAD_HTTP_${uploadRes.status}`;
        }
      } else {
        storageWarning = `BACKUP_BUCKET_HTTP_${bucketState.status || "ERROR"}`;
      }
    } else {
      storageWarning = "BACKUP_STORAGE_NOT_CONFIGURED";
    }

    await db
      .insert(schema.auditLogs)
      .values({
        userId: null,
        action: "cron_backup_completed",
        entity: "system",
        entityId: objectPath,
        newValues: {
          storageUploaded,
          storageBucket: storageUploaded ? backupBucket : null,
          storageWarning,
          counts,
        },
      })
      .catch(() => {});

    return Response.json(
      {
        ok: true,
        backupId: objectPath,
        storageUploaded,
        bucket: storageUploaded ? backupBucket : null,
        storageWarning,
        counts,
        excludedSensitiveTables: snapshot.excludedSensitiveTables,
        durationMs: Date.now() - startedAt,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    await captureServerException(err, { route: "/api/cron/backup" });
    return Response.json(
      { ok: false, error: "BACKUP_FAILED" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const Route = createFileRoute("/api/cron/backup")({
  server: {
    handlers: {
      GET: async ({ request }) => runScheduledBackup(request),
    },
  },
});
