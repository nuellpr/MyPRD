import {
  clearPending2faSetupCookie,
  getUserTotpSecret,
  readPending2faSetupCookie,
  requireUser,
  setPending2faSetupCookie,
  setTwoFactorConfig,
  toPublicUser,
} from "@/lib/auth";
import { buildOtpVerificationEmail } from "@/lib/auth-email";
import { sendEmail } from "@/lib/email";
import { errorToResponse, jsonError, jsonOk, publicOrigin, readJson } from "@/lib/http";
import { assertNotLocked } from "@/lib/lockout";
import { issueOtp, otpLockoutKey, verifyOtp, verifyTotpAttempt } from "@/lib/otp";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { buildOtpAuthUri, formatTotpSecret, generateTotpSecret, renderTotpQrDataUrl } from "@/lib/totp";

/** POST: Mulai aktivasi 2FA atau kirim kode konfirmasi penonaktifan 2FA. */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const limited = rateLimit(`settings-2fa:${user.id}`, 5, 15 * 60_000);
    if (!limited.allowed) {
      return Response.json(
        { error: "Terlalu banyak permintaan 2FA. Coba lagi beberapa menit lagi." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
      );
    }
    const body = await readJson<{ method?: unknown; action?: unknown }>(request);
    const ip = clientIp(request);
    const origin = publicOrigin(request);
    const userAgent = request.headers.get("user-agent") ?? "";

    if (body.action === "disable") {
      if (user.two_factor_enabled !== 1) {
        return jsonError("2FA belum diaktifkan pada akun ini.", 400);
      }
      assertNotLocked(otpLockoutKey(user.email, "2fa"), "Verifikasi 2FA");
      const activeMethod = user.two_factor_method === "totp" && user.two_factor_secret_enc ? "totp" : "email";
      if (activeMethod === "totp") {
        return jsonOk({ action: "disable", method: "totp" });
      }
      const code = issueOtp(user.email, "2fa", user.id);
      const mail = buildOtpVerificationEmail({
        email: user.email,
        code,
        kind: "2fa_disable",
        origin,
        ip,
        userAgent,
      });
      await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
      const response: { action: "disable"; method: "email"; email: string; devCode?: string } = {
        action: "disable",
        method: "email",
        email: user.email,
      };
      if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) {
        response.devCode = code;
      }
      return jsonOk(response);
    }

    const method = body.method === "totp" ? "totp" : body.method === "email" ? "email" : null;
    if (!method) {
      return jsonError('Pilih metode 2FA ("email" atau "totp").', 400);
    }

    assertNotLocked(otpLockoutKey(user.email, "2fa"), "Verifikasi 2FA");

    if (method === "email") {
      await clearPending2faSetupCookie();
      const code = issueOtp(user.email, "2fa", user.id);
      const mail = buildOtpVerificationEmail({
        email: user.email,
        code,
        kind: "2fa_enable",
        origin,
        ip,
        userAgent,
      });
      await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
      const response: { method: "email"; email: string; devCode?: string } = {
        method: "email",
        email: user.email,
      };
      if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) {
        response.devCode = code;
      }
      return jsonOk(response);
    }

    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri(user.email, secret);
    const qrDataUrl = await renderTotpQrDataUrl(uri);
    await setPending2faSetupCookie(user.id, secret);
    return jsonOk({
      method: "totp",
      secret,
      formattedSecret: formatTotpSecret(secret),
      qrDataUrl,
    });
  } catch (error) {
    return errorToResponse(error);
  }
}

/** PATCH: Konfirmasi aktivasi atau penonaktifan 2FA dengan kode autentikasi 6 digit. */
export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson<{ enabled?: unknown; method?: unknown; code?: unknown }>(request);
    if (typeof body.enabled !== "boolean") {
      return jsonError("Status 2FA harus bernilai true atau false.", 400);
    }

    const code = typeof body.code === "string" ? body.code.trim() : "";

    if (!body.enabled) {
      if (user.two_factor_enabled !== 1) {
        return jsonError("2FA memang sudah nonaktif.", 400);
      }
      if (!/^\d{6}$/.test(code)) {
        return jsonError("Masukkan kode autentikasi 6 digit untuk menonaktifkan 2FA.", 400);
      }
      if (user.two_factor_method === "totp" && user.two_factor_secret_enc) {
        const secret = getUserTotpSecret(user);
        if (!secret) {
          return jsonError("Konfigurasi autentikator tidak valid.", 400);
        }
        verifyTotpAttempt(user.email, secret, code);
      } else {
        verifyOtp(user.email, "2fa", code);
      }
      await clearPending2faSetupCookie();
      const updated = setTwoFactorConfig(user.id, { enabled: false });
      if (!updated) return jsonError("User tidak ditemukan.", 404);
      return jsonOk({ user: toPublicUser(updated) });
    }

    const method = body.method === "totp" ? "totp" : body.method === "email" ? "email" : null;
    if (!method) {
      return jsonError('Metode 2FA harus "email" atau "totp".', 400);
    }
    if (!/^\d{6}$/.test(code)) {
      return jsonError("Masukkan kode autentikasi 6 digit.", 400);
    }

    let updated;
    if (method === "email") {
      verifyOtp(user.email, "2fa", code);
      updated = setTwoFactorConfig(user.id, { enabled: true, method: "email" });
    } else {
      const setup = await readPending2faSetupCookie();
      if (!setup || setup.userId !== user.id) {
        return jsonError("Sesi setup autentikator kedaluwarsa. Muat ulang QR atau kunci.", 400);
      }
      verifyTotpAttempt(user.email, setup.secret, code);
      updated = setTwoFactorConfig(user.id, { enabled: true, method: "totp", secret: setup.secret });
    }

    await clearPending2faSetupCookie();
    if (!updated) return jsonError("User tidak ditemukan.", 404);
    return jsonOk({ user: toPublicUser(updated) });
  } catch (error) {
    return errorToResponse(error);
  }
}
