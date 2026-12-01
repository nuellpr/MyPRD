import { AuthError, authenticate, setPending2faCookie, setSessionCookie, toPublicUser } from "@/lib/auth";
import { buildOtpVerificationEmail } from "@/lib/auth-email";
import { sendEmail } from "@/lib/email";
import { errorToResponse, jsonError, jsonOk, publicOrigin, readJson } from "@/lib/http";
import { assertNotLocked, clearLockout, recordFailedAttempt } from "@/lib/lockout";
import { issueOtp, otpLockoutKey } from "@/lib/otp";
import { AUTH_RATE_LIMIT, clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const limited = rateLimit(`login:${ip}`, AUTH_RATE_LIMIT.limit, AUTH_RATE_LIMIT.windowMs);
    if (!limited.allowed) {
      return Response.json(
        { error: "Terlalu banyak percobaan login. Coba lagi nanti." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
      );
    }

    const body = await readJson<{ email?: string; password?: string }>(request);
    const email = String(body.email ?? "").trim().toLowerCase();
    const lockKey = email ? `login:${email}` : "";
    if (lockKey) assertNotLocked(lockKey, "Login");

    let user;
    try {
      user = authenticate(email, String(body.password ?? ""));
    } catch (error) {
      if (error instanceof AuthError && error.status === 401 && lockKey) {
        const attempt = recordFailedAttempt(lockKey);
        if (attempt.locked) {
          return jsonError(
            "Percobaan login gagal 5 kali berturut-turut. Akun dikunci selama 24 jam untuk keamanan.",
            429,
          );
        }
        return jsonError(
          `Email atau password salah. Sisa percobaan: ${attempt.remainingAttempts} kali sebelum cooldown 24 jam.`,
          401,
        );
      }
      throw error;
    }

    if (lockKey) clearLockout(lockKey);

    if (user.two_factor_enabled === 1) {
      const method = user.two_factor_method === "totp" && user.two_factor_secret_enc ? "totp" : "email";
      assertNotLocked(otpLockoutKey(user.email, "2fa"), "Verifikasi 2FA");
      let devCode: string | undefined;
      if (method === "email") {
        const code = issueOtp(user.email, "2fa", user.id);
        const mail = buildOtpVerificationEmail({
          email: user.email,
          code,
          kind: "2fa_login",
          origin: publicOrigin(request),
          ip,
          userAgent: request.headers.get("user-agent") ?? "",
        });
        await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
        if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) {
          devCode = code;
        }
      }
      await setPending2faCookie(user.id, user.email);
      return jsonOk({
        requires2fa: true,
        email: user.email,
        twoFactorMethod: method,
        ...(devCode ? { devCode } : {}),
      });
    }

    await setSessionCookie(user.id);
    return jsonOk({ user: toPublicUser(user) });
  } catch (error) {
    return errorToResponse(error);
  }
}
