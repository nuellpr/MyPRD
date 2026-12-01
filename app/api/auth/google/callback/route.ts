import crypto from "node:crypto";
import { cookies } from "next/headers";
import { AuthError, findUserByEmail, setPending2faCookie, setSessionCookie } from "@/lib/auth";
import { buildOtpVerificationEmail } from "@/lib/auth-email";
import { sendEmail } from "@/lib/email";
import { errorToResponse, publicOrigin } from "@/lib/http";
import { assertNotLocked } from "@/lib/lockout";
import { issueOtp, otpLockoutKey } from "@/lib/otp";
import {
  OAuthError,
  exchangeGoogleCode,
  fetchGoogleProfile,
  googleConfigured,
  googleRedirectUri,
  verifyOAuthState,
} from "@/lib/oauth";
import { clientIp } from "@/lib/rate-limit";
import { findOrCreateOAuthUser } from "@/lib/repo";

/** Callback Google: tukar code → profil. Akun baru wajib verifikasi OTP dulu. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = publicOrigin(request);
  const ip = clientIp(request);
  const userAgent = request.headers.get("user-agent") ?? "";
  const fail = () => Response.redirect(`${origin}/login?oauth=gagal`, 302);
  try {
    if (!googleConfigured() || url.searchParams.get("error")) return fail();
    const rawState = url.searchParams.get("state") ?? "";
    const store = await cookies();
    const expectedState = store.get("myprd_oauth_state")?.value ?? "";
    store.delete("myprd_oauth_state");
    const a = Buffer.from(rawState, "utf8");
    const b = Buffer.from(expectedState, "utf8");
    if (!expectedState || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return fail();
    const verified = verifyOAuthState(rawState);
    const code = url.searchParams.get("code");
    if (!code || !verified) return fail();

    const redirectUri = googleRedirectUri(origin);
    const accessToken = await exchangeGoogleCode(code, redirectUri);
    const profile = await fetchGoogleProfile(accessToken);
    const isNew = !findUserByEmail(profile.email);
    const user = findOrCreateOAuthUser(profile.email, profile.name);

    if (isNew || user.email_verified === 0) {
      const otp = issueOtp(user.email, "google", user.id);
      const mail = buildOtpVerificationEmail({
        email: user.email,
        code: otp,
        kind: "google",
        origin,
        ip,
        userAgent,
      });
      await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
      const params = new URLSearchParams({ email: user.email, purpose: "google" });
      if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) params.set("devCode", otp);
      return Response.redirect(`${origin}/verifikasi-otp?${params}`, 302);
    }

    if (user.two_factor_enabled === 1) {
      const method = user.two_factor_method === "totp" && user.two_factor_secret_enc ? "totp" : "email";
      let otp: string | undefined;
      try {
        assertNotLocked(otpLockoutKey(user.email, "2fa"), "Verifikasi 2FA");
        if (method === "email") {
          otp = issueOtp(user.email, "2fa", user.id);
        }
      } catch (err) {
        if (err instanceof AuthError && err.status === 429) {
          return Response.redirect(`${origin}/login?oauth=locked`, 302);
        }
        throw err;
      }
      if (method === "email" && otp) {
        const mail = buildOtpVerificationEmail({
          email: user.email,
          code: otp,
          kind: "2fa_login",
          origin,
          ip,
          userAgent,
        });
        await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
      }
      await setPending2faCookie(user.id, user.email);
      const params = new URLSearchParams({
        email: user.email,
        purpose: "2fa",
        method,
        next: verified.next,
      });
      if (otp && process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) params.set("devCode", otp);
      return Response.redirect(`${origin}/verifikasi-otp?${params}`, 302);
    }

    await setSessionCookie(user.id);
    return Response.redirect(`${origin}${verified.next}`, 302);
  } catch (error) {
    // Kegagalan OAuth (user batal, code basi, dsb.) → kembali ke login,
    // bukan halaman JSON mentah.
    if (error instanceof OAuthError) return fail();
    return errorToResponse(error);
  }
}
