import { createUser } from "@/lib/auth";
import { buildOtpVerificationEmail } from "@/lib/auth-email";
import { getDb } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { assertNotLocked } from "@/lib/lockout";
import { issueOtp, otpLockoutKey } from "@/lib/otp";
import { errorToResponse, jsonOk, publicOrigin, readJson } from "@/lib/http";
import { AUTH_RATE_LIMIT, clientIp, rateLimit } from "@/lib/rate-limit";
import { sanitizeUserText } from "@/lib/safety";

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const limited = rateLimit(`register:${ip}`, AUTH_RATE_LIMIT.limit, AUTH_RATE_LIMIT.windowMs);
    if (!limited.allowed) {
      return Response.json(
        { error: "Terlalu banyak percobaan. Coba lagi nanti." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
      );
    }

    const body = await readJson<{ email?: string; password?: string; name?: string }>(request);
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email) {
      assertNotLocked(otpLockoutKey(email, "register"), "Pendaftaran");
    }

    const user = createUser({
      email,
      password: String(body.password ?? ""),
      name: sanitizeUserText(body.name, 80),
    });

    const code = issueOtp(user.email, "register", user.id);
    const mail = buildOtpVerificationEmail({
      email: user.email,
      code,
      kind: "register",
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
    } catch (error) {
      getDb().prepare("DELETE FROM users WHERE id = ?").run(user.id);
      throw error;
    }

    const response: { ok: true; email: string; devCode?: string } = { ok: true, email: user.email };
    if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) response.devCode = code;
    return jsonOk(response, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
