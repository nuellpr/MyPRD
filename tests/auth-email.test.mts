import assert from "node:assert/strict";
import test from "node:test";

const { buildOtpVerificationEmail } = await import("../lib/auth-email.ts");

test("buildOtpVerificationEmail menyertakan logo, kode 6 digit, dan mengamankan XSS untuk semua jenis", () => {
  const fixedNow = new Date("2026-11-27T16:10:13.000Z");

  for (const kind of ["register", "google", "2fa_login", "2fa_enable", "2fa_disable", "reset"] as const) {
    const mail = buildOtpVerificationEmail({
      email: "nuel+test@myprd.site",
      code: "387549",
      kind,
      origin: "https://myprd.site",
      ip: "203.0.113.42",
      userAgent: 'Mozilla/5.0 <script>alert("xss")</script>',
      now: fixedNow,
    });

    assert.ok(mail.subject.length > 5);
    assert.ok(mail.html.includes("https://myprd.site/logo-mark.png"));
    assert.ok(mail.html.includes("387549"));
    assert.ok(mail.html.includes("nuel+test@myprd.site"));
    assert.ok(mail.html.includes("2026-11-27 23:10:13 WIB (UTC+7)"));
    assert.ok(mail.html.includes("203.0.113.42"));
    assert.ok(mail.html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
    assert.equal(mail.html.includes("<script>alert"), false);
    assert.ok(mail.html.includes("https://myprd.site/settings"));
    assert.ok(mail.html.includes("https://myprd.site/privacy"));
  }
});
