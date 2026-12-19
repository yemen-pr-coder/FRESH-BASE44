// Server-side transactional email client using Resend REST API (`RESEND_API_KEY`).
// Never expose RESEND_API_KEY to browser bundles.

const RESEND_API_URL = "https://api.resend.com/emails";

export function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "FRESH <onboarding@resend.dev>";
  return {
    configured: Boolean(apiKey),
    apiKey,
    from,
  };
}

export function isResendConfigured() {
  return getResendConfig().configured;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendPasswordResetEmail({ to, resetUrl }, { fetchImpl = globalThis.fetch } = {}) {
  const cfg = getResendConfig();
  if (!cfg.configured) {
    throw Object.assign(
      new Error("خدمة البريد الإلكتروني (Resend) غير مهيأة على الخادم"),
      { status: 503, code: "EMAIL_NOT_CONFIGURED" },
    );
  }

  const safeUrl = escapeHtml(resetUrl);
  const html = `
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; line-height: 1.7; color: #1f2937; max-width: 520px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #15803d; margin-bottom: 12px;">استعادة كلمة المرور — FRESH</h2>
      <p>تلقينا طلباً لإعادة تعيين كلمة المرور لحسابك في متجر FRESH.</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 22px; border-radius: 10px;">
          تعيين كلمة مرور جديدة
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">هذا الرابط صالح لمدة 30 دقيقة ولمرة واحدة فقط. إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان.</p>
    </div>
  `.trim();

  const text = `استعادة كلمة المرور — FRESH\n\nلتعيين كلمة مرور جديدة، افتح الرابط التالي (صالح لمدة 30 دقيقة):\n${resetUrl}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.`;

  const res = await fetchImpl(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: cfg.from,
      to: [to],
      subject: "استعادة كلمة المرور — FRESH",
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw Object.assign(
      new Error(`فشل إرسال بريد استعادة كلمة المرور عبر Resend (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ""}`),
      { status: 502, code: "EMAIL_SEND_FAILED" },
    );
  }

  const data = await res.json().catch(() => ({}));
  return { ok: true, id: data?.id || null };
}
