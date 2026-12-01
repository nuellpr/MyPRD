/**
 * Template email kode verifikasi bergaya bersih (terinspirasi Cloudflare)
 * dengan logo MyPRD, kode menonjol siap salin, detail permintaan (waktu, IP,
 * browser), dan tautan pengaturan keamanan.
 */
import { escapeHtml } from "./billing-email.ts";

export type OtpEmailKind =
  | "register"
  | "google"
  | "2fa_login"
  | "2fa_enable"
  | "2fa_disable"
  | "reset";

export interface OtpEmailInput {
  email: string;
  code: string;
  kind: OtpEmailKind;
  origin: string;
  ip?: string;
  userAgent?: string;
  now?: Date;
}

interface KindCopy {
  subject: string;
  heading: string;
  actionText: string;
  whyText: string;
}

const KIND_COPY: Record<OtpEmailKind, KindCopy> = {
  register: {
    subject: "Kode verifikasi pendaftaran MyPRD",
    heading: "Verifikasi pendaftaran akun diperlukan",
    actionText: "Permintaan pendaftaran akun baru dibuat untuk",
    whyText: "Anda memulai pendaftaran akun baru di MyPRD dengan alamat email",
  },
  google: {
    subject: "Kode verifikasi masuk Google MyPRD",
    heading: "Verifikasi masuk dengan Google",
    actionText: "Permintaan verifikasi email untuk akun Google dibuat untuk",
    whyText: "Anda masuk untuk pertama kalinya ke MyPRD lewat Google menggunakan email",
  },
  "2fa_login": {
    subject: "Kode verifikasi login 2FA MyPRD",
    heading: "Upaya masuk memerlukan verifikasi",
    actionText: "Permintaan masuk (login 2FA) baru dilakukan untuk akun",
    whyText: "Ada upaya masuk ke akun MyPRD yang terhubung dengan email",
  },
  "2fa_enable": {
    subject: "Kode aktivasi 2FA MyPRD",
    heading: "Konfirmasi aktivasi 2FA",
    actionText: "Permintaan pengaktifan autentikasi dua faktor (2FA) dibuat untuk",
    whyText: "Anda mengaktifkan proteksi autentikasi dua faktor (2FA) via email untuk akun",
  },
  "2fa_disable": {
    subject: "Kode konfirmasi nonaktifkan 2FA MyPRD",
    heading: "Konfirmasi penonaktifan 2FA",
    actionText: "Permintaan menonaktifkan autentikasi dua faktor (2FA) dibuat untuk",
    whyText: "Ada permintaan untuk menonaktifkan 2FA di pengaturan keamanan akun",
  },
  reset: {
    subject: "Kode reset password MyPRD",
    heading: "Permintaan reset password akun",
    actionText: "Permintaan reset password akun dibuat untuk",
    whyText: "Ada permintaan mengatur ulang password akun MyPRD untuk email",
  },
};

function formatWibTime(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${wib.toISOString().slice(0, 19).replace("T", " ")} WIB (UTC+7)`;
}

/** Bangun subject + HTML email kode verifikasi/OTP yang kompatibel Gmail & Outlook. */
export function buildOtpVerificationEmail(input: OtpEmailInput): { subject: string; html: string } {
  const copy = KIND_COPY[input.kind];
  const origin = input.origin.replace(/\/+$/, "") || "https://myprd.site";
  let hostLabel = "myprd.site";
  try {
    hostLabel = new URL(origin).host || "myprd.site";
  } catch {
    // Gunakan fallback domain publik.
  }

  const safeEmail = escapeHtml(input.email.trim());
  const safeCode = escapeHtml(input.code.trim());
  const safeIp = escapeHtml((input.ip ?? "").trim() || "Tidak terdeteksi");
  const rawUa = (input.userAgent ?? "").trim().slice(0, 180);
  const safeUa = escapeHtml(rawUa || "Tidak diketahui");
  const timeText = escapeHtml(formatWibTime(input.now ?? new Date()));
  const year = (input.now ?? new Date()).getUTCFullYear();

  const logoUrl = escapeHtml(`${origin}/logo-mark.png`);
  const settingsUrl = escapeHtml(`${origin}/settings`);
  const homeUrl = escapeHtml(origin);
  const communityUrl = escapeHtml(`${origin}/komunitas`);
  const privacyUrl = escapeHtml(`${origin}/privacy`);

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(copy.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#4f7cff,#35d6ff,#a78bfa);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 32px 24px;">
              <!-- Header Logo & Badge -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:24px;">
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
                    <span style="display:inline-block;padding:4px 11px;border-radius:999px;background-color:#eff6ff;border:1px solid #bfdbfe;font-size:11px;font-weight:700;letter-spacing:0.04em;color:#1d4ed8;text-transform:uppercase;">
                      Keamanan Akun
                    </span>
                  </td>
                </tr>
              </table>

              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:700;color:#0f172a;">
                ${escapeHtml(copy.heading)}
              </h1>

              <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#334155;">
                ${escapeHtml(copy.actionText)} <span style="color:#2563eb;font-weight:600;">${safeEmail}</span>. Masukkan kode berikut pada halaman verifikasi untuk melanjutkan:
              </p>

              <!-- Kode 6 digit menonjol -->
              <div style="margin:22px 0 26px;padding:18px 16px;background-color:#f1f5f9;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">
                <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:10px;color:#0f172a;">${safeCode}</span>
              </div>

              <h2 style="margin:0 0 10px;font-size:16px;line-height:1.4;font-weight:700;color:#0f172a;">
                Detail permintaan
              </h2>
              <ul style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:1.7;color:#334155;">
                <li><strong>Waktu:</strong> ${timeText}</li>
                <li><strong>Alamat IP:</strong> <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safeIp}</span></li>
                <li><strong>Browser / Perangkat:</strong> ${safeUa}</li>
              </ul>

              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#334155;">
                Jika ini bukan Anda, segera <a href="${settingsUrl}" style="color:#2563eb;text-decoration:underline;">ganti password Anda</a> dan periksa pengaturan <a href="${settingsUrl}" style="color:#2563eb;text-decoration:underline;">autentikasi dua faktor (2FA)</a>.
              </p>

              <h2 style="margin:0 0 8px;font-size:15px;line-height:1.4;font-weight:700;color:#0f172a;">
                Mengapa saya menerima email ini?
              </h2>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
                ${escapeHtml(copy.whyText)} <span style="color:#2563eb;">${safeEmail}</span>. Kode ini dibuat otomatis, berlaku selama 10 menit, dan verifikasi akan dikunci 24 jam jika terjadi 5 kali kegagalan berturut-turut.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;line-height:1.6;color:#64748b;">
              <p style="margin:0 0 6px;">Hak Cipta © ${year} MyPRD</p>
              <p style="margin:0;">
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

  return { subject: copy.subject, html };
}
