import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isPaymentEnabled, verifyMoyasarWebhook } from "@/lib/payments/gateway.server";
import { hasPostgresDatabase } from "@/lib/storeRepo";
import { recordLocalPaymentWebhookEvent } from "@/lib/localStore";

const MoyasarWebhookSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  type: z.string().min(1).max(64),
  secret_token: z.string().max(256).optional(),
  data: z
    .object({
      id: z.string().min(1).max(128),
      status: z.string().min(1).max(32),
      amount: z.number().int().nonnegative().optional(),
      currency: z.string().max(10).optional(),
      metadata: z.object({ orderId: z.string().max(128).optional() }).optional(),
    })
    .optional(),
});

export const Route = createFileRoute("/api/webhooks/moyasar")({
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

        const rawBody = await request.text();
        let parsedJson;
        try {
          parsedJson = JSON.parse(rawBody);
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }

        const signatureHeader = request.headers.get("x-moyasar-signature") || "";
        if (
          !verifyMoyasarWebhook({
            rawBody,
            signatureHeader,
            secretToken: parsedJson?.secret_token || "",
          })
        ) {
          return Response.json({ error: "Invalid webhook signature" }, { status: 401 });
        }

        const parsed = MoyasarWebhookSchema.safeParse(parsedJson);
        if (!parsed.success) {
          return Response.json({ error: "Malformed webhook event" }, { status: 400 });
        }

        const eventData = parsed.data.data;
        const orderId = eventData?.metadata?.orderId;
        const paymentStatus = eventData?.status || parsed.data.type;
        const paymentRef = eventData?.id || parsed.data.id || "";
        const eventId = parsed.data.id || eventData?.id || "";
        const expectedAmountHalalas =
          eventData?.amount !== undefined && eventData?.amount !== null
            ? Number(eventData.amount)
            : null;
        const currency = eventData?.currency || null;

        if (hasPostgresDatabase() && eventId) {
          try {
            const { pgApplyPaymentWebhook } = await import("@/lib/server/pgStore.server.ts");
            const res = await pgApplyPaymentWebhook({
              provider: "moyasar",
              eventId,
              orderId,
              paymentStatus,
              paymentRef,
              expectedAmountHalalas,
              currency,
              sanitizedPayload: {
                id: eventId,
                type: parsed.data.type,
                paymentId: eventData?.id || null,
                status: paymentStatus,
                amount: eventData?.amount ?? null,
                currency: eventData?.currency ?? "SAR",
              },
            });
            return Response.json(
              res.mismatch
                ? { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated, mismatch: true }
                : { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated },
              { status: 200 },
            );
          } catch (err) {
            console.error("Moyasar webhook persistence error:", err?.message || "unknown");
            return Response.json({ error: "Webhook persistence failed" }, { status: 500 });
          }
        }

        const res = await recordLocalPaymentWebhookEvent({
          provider: "moyasar",
          eventId,
          orderId,
          paymentStatus,
          paymentRef,
          expectedAmountHalalas,
          currency,
          sanitizedPayload: {
            id: eventId,
            type: parsed.data.type,
            paymentId: eventData?.id || null,
            status: paymentStatus,
            amount: eventData?.amount ?? null,
            currency: eventData?.currency ?? "SAR",
          },
        });

        return Response.json(
          res.mismatch
            ? { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated, mismatch: true }
            : { received: true, duplicate: res.duplicate, orderUpdated: res.orderUpdated },
          { status: 200 },
        );
      },
    },
  },
});
