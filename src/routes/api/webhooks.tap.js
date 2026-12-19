import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isPaymentEnabled, verifyTapWebhook } from "@/lib/payments/gateway.server";
import { hasPostgresDatabase } from "@/lib/storeRepo";
import { recordLocalPaymentWebhookEvent } from "@/lib/localStore";

const TapWebhookSchema = z.object({
  id: z.string().min(1).max(128),
  status: z.string().min(1).max(32),
  amount: z.union([z.number(), z.string()]).optional(),
  currency: z.string().max(10).optional(),
  reference: z
    .object({
      order: z.string().max(128).optional(),
      gateway: z.string().max(128).optional(),
      payment: z.string().max(128).optional(),
    })
    .optional(),
});

export const Route = createFileRoute("/api/webhooks/tap")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isPaymentEnabled()) {
          return Response.json(
            {
              error: "بوابة الدفع غير مفعلة حالياً (PAYMENT_ENABLED != true)",
              code: "PAYMENT_DISABLED_KYC",
            },
            { status: 503 },
          );
        }

        let payload;
        try {
          payload = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }

        const hashHeader =
          request.headers.get("hashstring") || request.headers.get("x-tap-signature") || "";

        if (!verifyTapWebhook({ payload, hashHeader })) {
          return Response.json({ error: "Invalid Tap hashstring" }, { status: 401 });
        }

        const parsed = TapWebhookSchema.safeParse(payload);
        if (!parsed.success) {
          return Response.json({ error: "Malformed Tap event" }, { status: 400 });
        }

        const orderId = parsed.data.reference?.order;
        const eventId = parsed.data.id;

        if (hasPostgresDatabase()) {
          try {
            const { pgApplyPaymentWebhook } = await import("@/lib/server/pgStore.server.ts");
            const res = await pgApplyPaymentWebhook({
              provider: "tap",
              eventId,
              orderId,
              paymentStatus: parsed.data.status,
              paymentRef: parsed.data.id,
              sanitizedPayload: {
                id: parsed.data.id,
                status: parsed.data.status,
                amount: parsed.data.amount ?? null,
                currency: parsed.data.currency ?? "SAR",
              },
            });
            return Response.json(
              { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated },
              { status: 200 },
            );
          } catch (err) {
            console.error("Tap webhook persistence error:", err?.message || "unknown");
            return Response.json({ error: "Webhook persistence failed" }, { status: 500 });
          }
        }

        const res = await recordLocalPaymentWebhookEvent({
          provider: "tap",
          eventId,
          orderId,
          paymentStatus: parsed.data.status,
          paymentRef: parsed.data.id,
          sanitizedPayload: {
            id: parsed.data.id,
            status: parsed.data.status,
            amount: parsed.data.amount ?? null,
            currency: parsed.data.currency ?? "SAR",
          },
        });

        return Response.json(
          { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated },
          { status: 200 },
        );
      },
    },
  },
});
