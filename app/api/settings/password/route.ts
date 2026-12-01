import { changePassword, requireUser, setSessionCookie } from "@/lib/auth";
import { errorToResponse, jsonError, jsonOk, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

/** Ganti password untuk user yang sedang login (bukan OAuth). */
export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const limited = rateLimit(`settings-password:${user.id}`, 5, 15 * 60_000);
    if (!limited.allowed) {
      return Response.json(
        { error: "Terlalu banyak percobaan ganti password. Coba lagi nanti." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
      );
    }
    const body = await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(request);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!currentPassword || !newPassword) {
      return jsonError("Password lama dan baru wajib diisi.", 400);
    }
    changePassword(user.id, currentPassword, newPassword);
    // Semua sesi lama dicabut; terbitkan sesi baru khusus perangkat ini.
    await setSessionCookie(user.id);
    return jsonOk({ ok: true });
  } catch (error) {
    return errorToResponse(error);
  }
}
