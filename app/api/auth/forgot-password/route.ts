import { findUserByEmail } from "@/lib/auth";
import { buildOtpVerificationEmail } from "@/lib/auth-email";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { issueOtp } from "@/lib/otp";
import { errorToResponse, jsonOk, publicOrigin, readJson } from "@/lib/http";

const RESET_RATE = { limit: 5, windowMs: 15 * 60 * 1000 };

/** Kirim kode OTP reset. Selalu balas generik agar email tidak bisa dibocorkan. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const limited = rateLimit(`forgot:${ip}`, RESET_RATE.limit, RESET_RATE.windowMs);
    if (!limited.allowed) return jsonOk({ ok: true });
    const body = await readJson<{ email?: unknown }>(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const user = email ? findUserByEmail(email) : undefined;
    if (!user) return jsonOk({ ok: true });

    const code = issueOtp(user.email, "reset", user.id);
    const mail = buildOtpVerificationEmail({
      email: user.email,
      code,
      kind: "reset",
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
