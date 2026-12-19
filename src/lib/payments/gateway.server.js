import { createHmac, timingSafeEqual } from "node:crypto";

export const PAYMENT_PROVIDERS = ["moyasar", "tap"];

export function isPaymentEnabled() {
  return process.env.PAYMENT_ENABLED === "true";
}

export function getPaymentProvider() {
  const configured = String(process.env.PAYMENT_PROVIDER || "moyasar")
    .trim()
    .toLowerCase();
  return configured === "tap" ? "tap" : "moyasar";
}

export function getPaymentGatewayStatus() {
  const enabled = isPaymentEnabled();
  const provider = getPaymentProvider();
  return {
    enabled,
    provider,
    kycRequired: !enabled,
    comingSoonPath: "/payments-soon",
    supportedMethods: [
      { id: "cash", label: "الدفع عند الاستلام", active: true },
      { id: "mada", label: "بطاقة مدى", active: enabled, provider },
      { id: "applepay", label: "Apple Pay", active: enabled, provider },
      { id: "card", label: "بطاقة ائتمانية", active: enabled, provider },
    ],
  };
}

function safeEqualHexOrUtf8(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a).trim(), "utf8");
  const bufB = Buffer.from(String(b).trim(), "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a Moyasar webhook request.
 * Fail-closed: returns false whenever MOYASAR_WEBHOOK_SECRET is unset or signature mismatches.
 */
export function verifyMoyasarWebhook({ rawBody = "", signatureHeader = "", secretToken = "" }) {
  const secret = process.env.MOYASAR_WEBHOOK_SECRET?.trim();
  if (!secret) return false;

  if (signatureHeader) {
    const expectedHmac = createHmac("sha256", secret).update(rawBody).digest("hex");
    if (safeEqualHexOrUtf8(signatureHeader, expectedHmac)) return true;
  }

  if (secretToken) {
    return safeEqualHexOrUtf8(secretToken, secret);
  }

  return false;
}

/**
 * Verifies a Tap Payments v2 webhook `hashstring` header using HMAC-SHA256.
 * Fail-closed: returns false whenever TAP_WEBHOOK_SECRET is unset or hashstring mismatches.
 */
export function verifyTapWebhook({ payload, hashHeader = "" }) {
  const secret = process.env.TAP_WEBHOOK_SECRET?.trim();
  if (!secret || !hashHeader || !payload || typeof payload !== "object") return false;

  const id = payload.id ?? "";
  const amount = payload.amount ?? "";
  const currency = payload.currency ?? "";
  const gatewayRef = payload.reference?.gateway ?? "";
  const paymentRef = payload.reference?.payment ?? "";
  const status = payload.status ?? "";
  const created = payload.transaction?.created ?? "";

  const toHash =
    `x_id${id}` +
    `x_amount${amount}` +
    `x_currency${currency}` +
    `x_gateway_reference${gatewayRef}` +
    `x_payment_reference${paymentRef}` +
    `x_status${status}` +
    `x_created${created}`;

  const expected = createHmac("sha256", secret).update(toHash).digest("hex");
  return safeEqualHexOrUtf8(hashHeader, expected);
}

/**
 * Initiates an online payment session (Moyasar or Tap).
 * Strictly blocked (503) while PAYMENT_ENABLED !== "true" or before KYC/KYB credentials exist.
 */
export async function initiateGatewayPayment({
  orderId,
  amountHalalas,
  description,
  callbackUrl,
  customerEmail,
  customerPhone,
}) {
  if (!isPaymentEnabled()) {
    throw Object.assign(
      new Error(
        "الدفع الإلكتروني معطّل حالياً بانتظار استكمال التوثيق التجاري (KYC/KYB) وتفعيل PAYMENT_ENABLED=true.",
      ),
      { status: 503, code: "PAYMENT_DISABLED_KYC" },
    );
  }

  const provider = getPaymentProvider();
  if (provider === "moyasar") {
    const apiKey = process.env.MOYASAR_SECRET_KEY?.trim();
    if (!apiKey) {
      throw Object.assign(new Error("مفتاح Moyasar غير مهيأ على الخادم"), {
        status: 503,
        code: "PAYMENT_NOT_CONFIGURED",
      });
    }
    const auth = Buffer.from(`${apiKey}:`).toString("base64");
    const res = await fetch("https://api.moyasar.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountHalalas,
        currency: "SAR",
        description,
        callback_url: callbackUrl,
        metadata: { orderId },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw Object.assign(new Error(data?.message || "تعذر إنشاء عملية الدفع عبر ميسر"), {
        status: 502,
        code: "GATEWAY_ERROR",
      });
    }
    return { provider: "moyasar", id: data.id, status: data.status, url: data.source?.transaction_url || null };
  }

  const tapKey = process.env.TAP_SECRET_KEY?.trim();
  if (!tapKey) {
    throw Object.assign(new Error("مفتاح Tap غير مهيأ على الخادم"), {
      status: 503,
      code: "PAYMENT_NOT_CONFIGURED",
    });
  }
  const amountSar = Number((amountHalalas / 100).toFixed(2));
  const res = await fetch("https://api.tap.company/v2/charges", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tapKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountSar,
      currency: "SAR",
      description,
      reference: { order: orderId },
      customer: {
        email: customerEmail || "customer@fresh.sa",
        phone: customerPhone ? { country_code: "966", number: customerPhone.replace(/^0/, "") } : undefined,
      },
      source: { id: "src_all" },
      redirect: { url: callbackUrl },
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw Object.assign(new Error(data?.errors?.[0]?.description || "تعذر إنشاء عملية الدفع عبر تاب"), {
      status: 502,
      code: "GATEWAY_ERROR",
    });
  }
  return { provider: "tap", id: data.id, status: data.status, url: data.transaction?.url || null };
}
