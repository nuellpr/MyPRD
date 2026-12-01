import { findUserByEmail, readPending2faCookie } from "@/lib/auth";
import { buildOtpVerificationEmail, type OtpEmailKind } from "@/lib/auth-email";
import { sendEmail } from "@/lib/email";
import { errorToResponse, jsonError, jsonOk, publicOrigin, readJson } from "@/lib/http";
import { assertNotLocked } from "@/lib/lockout";
import { issueOtp, otpLockoutKey, type OtpPurpose } from "@/lib/otp";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const RESEND_RATE = { limit: 5, windowMs: 15 * 60 * 1000 };

const PURPOSE_TO_KIND: Record<OtpPurpose, OtpEmailKind> = {
  register: "register",
  google: "google",
  reset: "reset",
  "2fa": "2fa_login",
};

/** Kirim ulang kode OTP untuk register, google, reset, atau 2FA. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const limited = rateLimit(`resend:${ip}`, RESEND_RATE.limit, RESEND_RATE.windowMs);
    if (!limited.allowed) return jsonOk({ ok: true });

    const body = await readJson<{ email?: unknown; purpose?: unknown }>(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const purpose: OtpPurpose =
      body.purpose === "google" || body.purpose === "reset" || body.purpose === "2fa" ? body.purpose : "register";

    if (purpose === "2fa") {
      const pending = await readPending2faCookie();
      if (!pending || pending.email.toLowerCase() !== email) {
        return jsonError("Sesi verifikasi 2FA kedaluwarsa. Silakan masuk ulang.", 401);
      }
    }

    if (email) {
      assertNotLocked(otpLockoutKey(email, purpose), purpose === "2fa" ? "Verifikasi 2FA" : "Verifikasi OTP");
    }

    const user = email ? findUserByEmail(email) : undefined;
    if (!user) return jsonOk({ ok: true });
    if (purpose === "2fa" && user.two_factor_method === "totp" && user.two_factor_secret_enc) {
      return jsonError("Akun ini memakai aplikasi Autentikator. Ambil kode 6 digit langsung dari aplikasimu.", 400);
    }
    if (purpose !== "reset" && purpose !== "2fa" && user.email_verified !== 0) return jsonOk({ ok: true });

    const code = issueOtp(user.email, purpose, user.id);
    const mail = buildOtpVerificationEmail({
      email: user.email,
      code,
      kind: PURPOSE_TO_KIND[purpose],
      origin: publicOrigin(request),
      ip,
      userAgent: request.headers.get("user-agent") ?? "",
    });
    try {
      await sendEmail({
        to: user.email,
        subject: mail.subject,
        html: mail.html,
      });
    } catch {
      // Jangan bocorkan kegagalan pengiriman ke klien (anti enumerasi).
    }

    const response: { ok: true; devCode?: string } = { ok: true };
    if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) response.devCode = code;
    return jsonOk(response);
  } catch (error) {
    return errorToResponse(error);
  }
}
