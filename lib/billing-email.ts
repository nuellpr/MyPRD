import { sendEmail } from "./email.ts";
import { formatIdr } from "./format.ts";
import { getPlan } from "./plans.ts";

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function methodLabel(provider: string): string {
  switch (provider) {
    case "qris":
      return "Pembayaran via QRIS";
    case "midtrans":
      return "Midtrans (QRIS / e-Wallet / Bank)";
    case "mayar":
      return "Mayar";
    default:
      return "Simulasi Lokal";
  }
}

type EmailTone = "brand" | "success" | "warning" | "danger" | "admin";

interface TonePalette {
  barGradient: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  ctaBg: string;
  ctaGradient: string;
}

const TONE_PALETTES: Record<EmailTone, TonePalette> = {
  brand: {
    barGradient: "linear-gradient(90deg,#4f7cff,#35d6ff,#a78bfa)",
    pillBg: "#eff6ff",
    pillBorder: "#bfdbfe",
    pillText: "#1d4ed8",
    ctaBg: "#2563eb",
    ctaGradient: "linear-gradient(90deg,#3b82f6,#2563eb)",
  },
  success: {
    barGradient: "linear-gradient(90deg,#10b981,#34d399,#38bdf8)",
    pillBg: "#ecfdf5",
    pillBorder: "#a7f3d0",
    pillText: "#047857",
    ctaBg: "#059669",
    ctaGradient: "linear-gradient(90deg,#10b981,#059669)",
  },
  warning: {
    barGradient: "linear-gradient(90deg,#f59e0b,#fbbf24,#fb923c)",
    pillBg: "#fffbeb",
    pillBorder: "#fde68a",
    pillText: "#b45309",
    ctaBg: "#2563eb",
    ctaGradient: "linear-gradient(90deg,#3b82f6,#2563eb)",
  },
  danger: {
    barGradient: "linear-gradient(90deg,#f43f5e,#fb7185,#f97316)",
    pillBg: "#fff1f2",
    pillBorder: "#fecdd3",
    pillText: "#be123c",
    ctaBg: "#e11d48",
    ctaGradient: "linear-gradient(90deg,#f43f5e,#e11d48)",
  },
  admin: {
    barGradient: "linear-gradient(90deg,#6366f1,#8b5cf6,#35d6ff)",
    pillBg: "#eef2ff",
    pillBorder: "#c7d2fe",
    pillText: "#4338ca",
    ctaBg: "#4f46e5",
    ctaGradient: "linear-gradient(90deg,#6366f1,#4f46e5)",
  },
};

function originFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Fallback ke APP_URL / domain publik jika URL relatif.
  }
  return (process.env.APP_URL ?? "https://myprd.site").replace(/\/+$/, "") || "https://myprd.site";
}

interface ReceiptRow {
  label: string;
  valueHtml: string;
  highlight?: boolean;
}

function receiptTable(rows: ReceiptRow[]): string {
  const rowHtml = rows
    .map((row, idx) => {
      const topBorder = idx === 0 ? "" : "border-top:1px solid #e2e8f0;";
      const rowBg = row.highlight ? "background-color:#f8fafc;" : "";
      const labelStyle = row.highlight
        ? "font-weight:700;color:#0f172a;"
        : "color:#64748b;";
      const valueStyle = row.highlight
        ? "font-weight:700;color:#2563eb;font-size:15px;"
        : "font-weight:600;color:#0f172a;";
      return `<tr style="${rowBg}">
        <td style="padding:11px 14px;${topBorder}font-size:13px;${labelStyle}">${escapeHtml(row.label)}</td>
        <td style="padding:11px 14px;${topBorder}text-align:right;font-size:13px;${valueStyle}">${row.valueHtml}</td>
      </tr>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin:16px 0;">
    ${rowHtml}
  </table>`;
}

function wrapEmailLayout(options: {
  title: string;
  badge: string;
  subtitle?: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
  originUrl: string;
  tone: EmailTone;
}): string {
  const palette = TONE_PALETTES[options.tone];
  const origin = originFromUrl(options.originUrl);
  let hostLabel = "myprd.site";
  try {
    hostLabel = new URL(origin).host || "myprd.site";
  } catch {
    // Gunakan fallback domain publik.
  }

  const year = new Date().getUTCFullYear();
  const safeTitle = escapeHtml(options.title);
  const safeBadge = escapeHtml(options.badge);
  const safeSubtitle = options.subtitle ? escapeHtml(options.subtitle) : "";

  const logoUrl = escapeHtml(`${origin}/logo-mark.png`);
  const homeUrl = escapeHtml(origin);
  const communityUrl = escapeHtml(`${origin}/komunitas`);
  const privacyUrl = escapeHtml(`${origin}/privacy`);

  const ctaHtml = options.cta
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 6px;">
        <tr>
          <td style="border-radius:10px;background-color:${palette.ctaBg};background:${palette.ctaGradient};">
            <a href="${escapeHtml(options.cta.url)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
              ${escapeHtml(options.cta.label)}
            </a>
          </td>
        </tr>
      </table>`
    : "";

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${palette.barGradient};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 32px 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <a href="${homeUrl}" style="text-decoration:none;display:inline-block;">
                      <table role="presentation" cellspacing="0" cellpadding="0">
                        <tr>
                          <td style="vertical-align:middle;padding-right:10px;">
                            <img src="${logoUrl}" alt="MyPRD" width="36" height="30" style="display:block;border:0;border-radius:7px;" />
                          </td>
                          <td style="vertical-align:middle;">
                            <span style="font-size:20px;font-weight:800;letter-spacing:0.03em;color:#0f172a;">My</span><span style="font-size:20px;font-weight:800;letter-spacing:0.03em;color:#2563eb;">PRD</span>
                          </td>
                        </tr>
                      </table>
                    </a>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:4px 11px;border-radius:999px;background-color:${palette.pillBg};border:1px solid ${palette.pillBorder};font-size:11px;font-weight:700;letter-spacing:0.04em;color:${palette.pillText};text-transform:uppercase;">
                      ${safeBadge}
                    </span>
                  </td>
                </tr>
              </table>

              <h1 style="margin:22px 0 0;font-size:22px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${safeTitle}
              </h1>
              ${safeSubtitle ? `<p style="margin:6px 0 0;font-size:14px;line-height:1.5;color:#64748b;">${safeSubtitle}</p>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px;font-size:14px;line-height:1.65;color:#334155;">
              ${options.bodyHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;line-height:1.6;color:#64748b;">
              <p style="margin:0 0 6px;">Email otomatis dari MyPRD — Platform PRD &amp; Task Breakdown untuk AI Coding Agent.</p>
              <p style="margin:0;">
                Hak Cipta © ${year} MyPRD
                &nbsp;·&nbsp;
                <a href="${homeUrl}" style="color:#64748b;text-decoration:none;">${escapeHtml(hostLabel)}</a>
                &nbsp;|&nbsp;
                <a href="${communityUrl}" style="color:#64748b;text-decoration:none;">Komunitas</a>
                &nbsp;|&nbsp;
                <a href="${privacyUrl}" style="color:#64748b;text-decoration:none;">Kebijakan Privasi</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function trySend(to: string, subject: string, html: string): Promise<boolean> {
  if (!to.trim()) return false;
  if (!process.env.RESEND_API_KEY) {
    await sendEmail({ to, subject, html });
    return false;
  }
  try {
    await sendEmail({ to, subject, html });
    return true;
  } catch (error) {
    console.error("[billing-email] Gagal kirim:", subject, error);
    return false;
  }
}

export interface OrderCreatedEmailInput {
  to: string;
  userName: string;
  orderId: string;
  planId: string;
  amountIdr: number;
  baseAmountIdr?: number;
  uniqueCode?: number;
  provider: string;
  merchantName?: string;
  nmid?: string;
  billingUrl: string;
}

export function buildOrderCreatedEmail(input: OrderCreatedEmailInput): { subject: string; html: string } {
  const plan = getPlan(input.planId);
  const uniqueCode = input.uniqueCode ?? 0;
  const baseAmount = input.baseAmountIdr ?? input.amountIdr;
  const subject = `[MyPRD] Tagihan Pembayaran Paket ${plan.name} — ${formatIdr(input.amountIdr)}`;

  const rows: ReceiptRow[] = [
    {
      label: "Order ID",
      valueHtml: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(input.orderId)}</span>`,
    },
    { label: "Metode", valueHtml: escapeHtml(methodLabel(input.provider)) },
    { label: "Harga paket", valueHtml: escapeHtml(formatIdr(baseAmount)) },
  ];
  if (uniqueCode > 0) {
    rows.push({
      label: "Kode unik QRIS",
      valueHtml: `<span style="color:#2563eb;">+${escapeHtml(formatIdr(uniqueCode))}</span>`,
    });
  }
  rows.push({
    label: "Total transfer",
    valueHtml: escapeHtml(formatIdr(input.amountIdr)),
    highlight: true,
  });

  const body = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(input.userName || "Builder")}</strong>,</p>
    <p style="margin:0 0 16px;">Order langganan paket <strong>${escapeHtml(plan.name)}</strong> kamu telah dibuat. Berikut rincian tagihannya:</p>
    <div style="margin:0 0 16px;padding:16px 18px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;">Total transfer · Paket ${escapeHtml(plan.name)}</div>
      <div style="margin-top:4px;font-size:24px;font-weight:800;color:#0f172a;">${escapeHtml(formatIdr(input.amountIdr))}</div>
    </div>
    ${receiptTable(rows)}
    ${
      input.merchantName
        ? `<div style="margin:14px 0 0;padding:12px 14px;background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;font-size:12px;line-height:1.55;color:#1e3a8a;">
            Merchant QRIS: <strong>${escapeHtml(input.merchantName)}</strong>${input.nmid ? ` (NMID ${escapeHtml(input.nmid)})` : ""}. Scan lewat GoPay, ShopeePay, DANA, OVO, LinkAja, atau m-Banking.
          </div>`
        : ""
    }
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: `Tagihan Paket ${plan.name}`,
      badge: "Tagihan Order",
      subtitle: "Selesaikan pembayaran untuk mengaktifkan paketmu.",
      bodyHtml: body,
      cta: {
        label: "Buka Halaman Pembayaran",
        url: input.billingUrl,
      },
      originUrl: input.billingUrl,
      tone: "brand",
    }),
  };
}

export function sendOrderCreatedEmail(input: OrderCreatedEmailInput): Promise<boolean> {
  const { subject, html } = buildOrderCreatedEmail(input);
  return trySend(input.to, subject, html);
}

export interface PaymentSubmittedEmailInput {
  to: string;
  userName: string;
  orderId: string;
  planId: string;
  amountIdr: number;
  note?: string;
  billingUrl: string;
}

export function buildPaymentSubmittedEmail(input: PaymentSubmittedEmailInput): { subject: string; html: string } {
  const plan = getPlan(input.planId);
  const subject = `[MyPRD] Konfirmasi Pembayaran QRIS Diterima (${input.orderId})`;
  const rows: ReceiptRow[] = [
    {
      label: "Order ID",
      valueHtml: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(input.orderId)}</span>`,
    },
    { label: "Paket", valueHtml: escapeHtml(plan.name) },
    { label: "Nominal transfer", valueHtml: escapeHtml(formatIdr(input.amountIdr)), highlight: true },
  ];
  if (input.note) {
    rows.push({
      label: "Catatan pengirim",
      valueHtml: `<em>${escapeHtml(input.note)}</em>`,
    });
  }

  const body = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(input.userName || "Builder")}</strong>,</p>
    <p style="margin:0 0 14px;">Terima kasih! Konfirmasi pembayaran via QRIS kamu sebesar <strong>${escapeHtml(formatIdr(input.amountIdr))}</strong> untuk paket <strong>${escapeHtml(plan.name)}</strong> sudah kami terima.</p>
    ${receiptTable(rows)}
    <div style="margin:14px 0 0;padding:12px 14px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px;line-height:1.55;color:#92400e;">
      Admin sedang mencocokkan mutasi pembayaranmu. Kamu akan menerima email lagi segera setelah paket aktif.
    </div>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: "Konfirmasi Pembayaran Diterima",
      badge: "Menunggu Verifikasi",
      subtitle: "Kami sedang mengecek mutasi transfer QRIS kamu.",
      bodyHtml: body,
      cta: {
        label: "Cek Status Order",
        url: input.billingUrl,
      },
      originUrl: input.billingUrl,
      tone: "warning",
    }),
  };
}

export function sendPaymentSubmittedEmail(input: PaymentSubmittedEmailInput): Promise<boolean> {
  const { subject, html } = buildPaymentSubmittedEmail(input);
  return trySend(input.to, subject, html);
}

export interface AdminQrisConfirmEmailInput {
  to: string;
  buyerName: string;
  buyerEmail: string;
  orderId: string;
  planId: string;
  amountIdr: number;
  note?: string;
  billingUrl: string;
}

export function buildAdminQrisConfirmEmail(input: AdminQrisConfirmEmailInput): { subject: string; html: string } {
  const plan = getPlan(input.planId);
  const subject = `[MyPRD Admin] Konfirmasi QRIS ${formatIdr(input.amountIdr)} (${plan.name})`;
  const rows: ReceiptRow[] = [
    { label: "Pembeli", valueHtml: escapeHtml(input.buyerName || input.buyerEmail) },
    {
      label: "Email",
      valueHtml: `<span style="color:#2563eb;">${escapeHtml(input.buyerEmail)}</span>`,
    },
    {
      label: "Order ID",
      valueHtml: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(input.orderId)}</span>`,
    },
    { label: "Paket", valueHtml: escapeHtml(plan.name) },
    { label: "Nominal unik", valueHtml: escapeHtml(formatIdr(input.amountIdr)), highlight: true },
  ];
  if (input.note) {
    rows.push({
      label: "Catatan",
      valueHtml: `<em>${escapeHtml(input.note)}</em>`,
    });
  }

  const body = `
    <p style="margin:0 0 12px;">User <strong>${escapeHtml(input.buyerName || input.buyerEmail)}</strong> menandai sudah transfer via QRIS.</p>
    ${receiptTable(rows)}
    <p style="margin:12px 0 0;font-size:13px;color:#475569;">Cocokkan nominal di notifikasi GoPay Merchant lalu setujui lewat panel admin di halaman Billing.</p>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: "Verifikasi Pembayaran Masuk",
      badge: "Admin Billing",
      subtitle: "Ada konfirmasi transfer QRIS yang perlu dicek.",
      bodyHtml: body,
      cta: {
        label: "Buka Panel Admin Billing",
        url: input.billingUrl,
      },
      originUrl: input.billingUrl,
      tone: "admin",
    }),
  };
}

export function sendAdminQrisConfirmEmail(input: AdminQrisConfirmEmailInput): Promise<boolean> {
  const { subject, html } = buildAdminQrisConfirmEmail(input);
  return trySend(input.to, subject, html);
}

export interface PaymentSuccessEmailInput {
  to: string;
  userName: string;
  orderId: string;
  planId: string;
  amountIdr: number;
  provider: string;
  dashboardUrl: string;
}

export function buildPaymentSuccessEmail(input: PaymentSuccessEmailInput): { subject: string; html: string } {
  const plan = getPlan(input.planId);
  const quotaLabel = plan.unlimited ? "PRD tak terbatas/bulan" : `${plan.monthlyQuota} PRD/bulan`;
  const subject = `[MyPRD] Pembayaran Berhasil — Paket ${plan.name} Sudah Aktif`;

  const body = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(input.userName || "Builder")}</strong>,</p>
    <div style="margin:0 0 16px;padding:14px 16px;background-color:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;color:#065f46;font-size:14px;line-height:1.55;">
      Pembayaranmu telah terverifikasi <strong>Lunas</strong>! Paket <strong>${escapeHtml(plan.name)}</strong> sekarang aktif di akunmu dengan kuota <strong>${escapeHtml(quotaLabel)}</strong>.
    </div>
    ${receiptTable([
      {
        label: "Order ID",
        valueHtml: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(input.orderId)}</span>`,
      },
      { label: "Metode", valueHtml: escapeHtml(methodLabel(input.provider)) },
      { label: "Status", valueHtml: `<span style="color:#059669;font-weight:700;">Lunas</span>` },
      { label: "Total dibayar", valueHtml: escapeHtml(formatIdr(input.amountIdr)), highlight: true },
    ])}
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: `Paket ${plan.name} Aktif`,
      badge: "Pembayaran Lunas",
      subtitle: "Akunmu siap membuat PRD tanpa hambatan.",
      bodyHtml: body,
      cta: {
        label: "Mulai Buat PRD di Dashboard",
        url: input.dashboardUrl,
      },
      originUrl: input.dashboardUrl,
      tone: "success",
    }),
  };
}

export function sendPaymentSuccessEmail(input: PaymentSuccessEmailInput): Promise<boolean> {
  const { subject, html } = buildPaymentSuccessEmail(input);
  return trySend(input.to, subject, html);
}

export interface PaymentRejectedEmailInput {
  to: string;
  userName: string;
  orderId: string;
  planId: string;
  amountIdr: number;
  billingUrl: string;
}

export function buildPaymentRejectedEmail(input: PaymentRejectedEmailInput): { subject: string; html: string } {
  const plan = getPlan(input.planId);
  const subject = `[MyPRD] Pembayaran Order ${input.orderId} Tidak Dapat Diverifikasi`;

  const body = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(input.userName || "Builder")}</strong>,</p>
    ${receiptTable([
      {
        label: "Order ID",
        valueHtml: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(input.orderId)}</span>`,
      },
      { label: "Paket", valueHtml: escapeHtml(plan.name) },
      { label: "Nominal", valueHtml: escapeHtml(formatIdr(input.amountIdr)) },
    ])}
    <div style="margin:14px 0 0;padding:12px 14px;background-color:#fff1f2;border:1px solid #fecdd3;border-radius:10px;font-size:13px;line-height:1.55;color:#9f1239;">
      Kami belum menemukan mutasi masuk sebesar <strong>${escapeHtml(formatIdr(input.amountIdr))}</strong> untuk order ini, sehingga order ditandai gagal. Jika dana sudah terpotong atau ingin mencoba lagi, silakan buat order baru di halaman Billing.
    </div>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: "Verifikasi Pembayaran Ditolak",
      badge: "Status Order",
      subtitle: "Pembayaran belum ditemukan di mutasi kami.",
      bodyHtml: body,
      cta: {
        label: "Kembali ke Billing",
        url: input.billingUrl,
      },
      originUrl: input.billingUrl,
      tone: "danger",
    }),
  };
}

export function sendPaymentRejectedEmail(input: PaymentRejectedEmailInput): Promise<boolean> {
  const { subject, html } = buildPaymentRejectedEmail(input);
  return trySend(input.to, subject, html);
}
