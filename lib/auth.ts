/**
 * Autentikasi: sesi berbasis cookie httpOnly + hash password scrypt,
 * plus login via Google OAuth (user OAuth tersimpan dengan password_hash NULL).
 *
 * Sesi dicatat juga di tabel `sessions`: cookie membawa `sid` bertanda tangan
 * HMAC, dan `currentUser()` menolak sesi yang barisnya sudah dihapus (logout)
 * atau sudah kedaluwarsa.
 */
import { cookies } from "next/headers";
import { AuthError } from "./auth-error.ts";
import { getDb, type UserRow } from "./db.ts";
import { effectivePlan } from "./plans.ts";
import { createSession, getActiveSession, revokeAllUserSessions, revokeSession } from "./repo.ts";
import {
  decryptContent,
  encryptContent,
  hashPassword,
  newId,
  signSession,
  signTwoFactorSetupToken,
  signTwoFactorToken,
  verifyPassword,
  verifySession,
  verifyTwoFactorSetupToken,
  verifyTwoFactorToken,
  type Pending2faPayload,
  type Pending2faSetupPayload,
} from "./crypto.ts";

export const SESSION_COOKIE = "myprd_session";
export const PENDING_2FA_COOKIE = "myprd_2fa_pending";
export const PENDING_2FA_SETUP_COOKIE = "myprd_2fa_setup";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 hari
const PENDING_2FA_TTL_MS = 1000 * 60 * 10; // 10 menit

export type TwoFactorMethod = "email" | "totp";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  plan: string;
  defaultModelId: string;
  phone: string;
  bio: string;
  avatarUrl: string;
  twoFactorEnabled: boolean;
  twoFactorMethod: TwoFactorMethod;
  createdAt: number;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    plan: effectivePlan(row.plan, row.plan_expires_at),
    defaultModelId: row.default_model_id,
    phone: row.phone,
    bio: row.bio,
    avatarUrl: row.avatar_url ?? "",
    twoFactorEnabled: row.two_factor_enabled === 1,
    twoFactorMethod: row.two_factor_method === "totp" ? "totp" : "email",
    createdAt: row.created_at,
  };
}

export function findUserByEmail(email: string): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase()) as UserRow | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export interface CreateUserInput {
  email: string;
  password: string;
  name?: string;
}

export function createUser({ email, password, name }: CreateUserInput): UserRow {
  const normalized = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
    throw new AuthError("Format email tidak valid.", 400);
  }
  if (password.length < 8) {
    throw new AuthError("Password minimal 8 karakter.", 400);
  }
  if (findUserByEmail(normalized)) {
    throw new AuthError("Email sudah terdaftar. Silakan login.", 409);
  }
  const row: UserRow = {
    id: newId("usr"),
    email: normalized,
    name: (name ?? "").trim() || normalized.split("@")[0],
    password_hash: hashPassword(password),
    plan: "free",
    default_model_id: "",
    phone: "",
    bio: "",
    avatar_url: "",
    two_factor_enabled: 0,
    two_factor_method: "email",
    two_factor_secret_enc: "",
    email_verified: 0,
    created_at: Date.now(),
  };
  getDb()
    .prepare(
      "INSERT INTO users (id, email, name, password_hash, plan, default_model_id, avatar_url, two_factor_enabled, two_factor_method, two_factor_secret_enc, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      row.id,
      row.email,
      row.name,
      row.password_hash,
      row.plan,
      row.default_model_id,
      row.avatar_url,
      row.two_factor_enabled,
      row.two_factor_method,
      row.two_factor_secret_enc,
      row.email_verified,
      row.created_at,
    );
  return row;
}

/** Simpan perubahan profil + foto profil + preferensi model AI user. */
export function updateUserProfile(
  userId: string,
  patch: { name?: string; defaultModelId?: string; phone?: string; bio?: string; avatarUrl?: string },
): UserRow | null {
  const current = findUserById(userId);
  if (!current) return null;
  getDb()
    .prepare("UPDATE users SET name = ?, default_model_id = ?, phone = ?, bio = ?, avatar_url = ? WHERE id = ?")
    .run(
      patch.name ?? current.name,
      patch.defaultModelId ?? current.default_model_id,
      patch.phone ?? current.phone,
      patch.bio ?? current.bio,
      patch.avatarUrl ?? current.avatar_url ?? "",
      userId,
    );
  return findUserById(userId) ?? null;
}

/** Atur konfigurasi 2FA (email OTP atau TOTP aplikasi autentikator terenkripsi). */
export function setTwoFactorConfig(
  userId: string,
  config: { enabled: boolean; method?: TwoFactorMethod; secret?: string | null },
): UserRow | null {
  const current = findUserById(userId);
  if (!current) return null;
  const enabled = config.enabled ? 1 : 0;
  const method: TwoFactorMethod = config.enabled ? (config.method === "totp" ? "totp" : "email") : "email";
  const secretEnc =
    config.enabled && method === "totp" && config.secret ? encryptContent(config.secret) : "";
  getDb()
    .prepare("UPDATE users SET two_factor_enabled = ?, two_factor_method = ?, two_factor_secret_enc = ? WHERE id = ?")
    .run(enabled, method, secretEnc, userId);
  return findUserById(userId) ?? null;
}

/** Dekripsi secret TOTP milik user jika metode TOTP aktif. */
export function getUserTotpSecret(user: UserRow): string | null {
  if (!user.two_factor_secret_enc) return null;
  try {
    return decryptContent(user.two_factor_secret_enc);
  } catch {
    return null;
  }
}

/** Ganti password setelah verifikasi password lama. User OAuth ditolak. */
export function changePassword(userId: string, currentPassword: string, newPassword: string): void {
  const user = findUserById(userId);
  if (!user || !user.password_hash) {
    throw new AuthError("Akun ini memakai Google. Ganti password tidak tersedia.", 400);
  }
  if (!verifyPassword(currentPassword, user.password_hash)) {
    throw new AuthError("Password lama salah.", 401);
  }
  if (newPassword.length < 8) {
    throw new AuthError("Password baru minimal 8 karakter.", 400);
  }
  getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), userId);
  revokeAllUserSessions(userId);
}

export function authenticate(email: string, password: string): UserRow {
  const user = findUserByEmail(email);
  // User OAuth tidak punya password — tolak di sini (bukan 500 dari scrypt).
  if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
    throw new AuthError("Email atau password salah.", 401);
  }
  if (user.email_verified === 0) {
    throw new AuthError("Email belum terverifikasi. Cek kode OTP yang kami kirim.", 403);
  }
  return user;
}

export { AuthError } from "./auth-error.ts";

export async function setSessionCookie(userId: string): Promise<void> {
  const store = await cookies();
  // Sesi dicatat di server supaya logout bisa mencabutnya tanpa menunggu TTL.
  const session = createSession(userId, SESSION_TTL_MS);
  const token = signSession({ userId, sid: session.id, exp: session.expiresAt });
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function setPending2faCookie(userId: string, email: string): Promise<void> {
  const store = await cookies();
  const token = signTwoFactorToken({ userId, email, exp: Date.now() + PENDING_2FA_TTL_MS });
  store.set(PENDING_2FA_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(PENDING_2FA_TTL_MS / 1000),
  });
}

export async function readPending2faCookie(): Promise<Pending2faPayload | null> {
  const store = await cookies();
  const token = store.get(PENDING_2FA_COOKIE)?.value;
  return token ? verifyTwoFactorToken(token) : null;
}

export async function clearPending2faCookie(): Promise<void> {
  const store = await cookies();
  store.delete(PENDING_2FA_COOKIE);
}

export async function setPending2faSetupCookie(userId: string, secret: string): Promise<void> {
  const store = await cookies();
  const token = signTwoFactorSetupToken({ userId, secret, exp: Date.now() + PENDING_2FA_TTL_MS });
  store.set(PENDING_2FA_SETUP_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(PENDING_2FA_TTL_MS / 1000),
  });
}

export async function readPending2faSetupCookie(): Promise<Pending2faSetupPayload | null> {
  const store = await cookies();
  const token = store.get(PENDING_2FA_SETUP_COOKIE)?.value;
  return token ? verifyTwoFactorSetupToken(token) : null;
}

export async function clearPending2faSetupCookie(): Promise<void> {
  const store = await cookies();
  store.delete(PENDING_2FA_SETUP_COOKIE);
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  const payload = verifySession(store.get(SESSION_COOKIE)?.value ?? "");
  if (payload?.sid) revokeSession(payload.sid);
  store.delete(SESSION_COOKIE);
}

/** User yang sedang login, atau null. Dipakai di route handler & server component. */
export async function currentUser(): Promise<UserRow | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifySession(token);
  if (!payload?.sid) return null;
  // Sesi harus masih ada di server: belum dicabut (logout) dan belum kedaluwarsa.
  const session = getActiveSession(payload.sid);
  if (!session || session.userId !== payload.userId) return null;
  const user = findUserById(payload.userId);
  if (!user) return null;
  return { ...user, plan: effectivePlan(user.plan, user.plan_expires_at) };
}

export async function requireUser(): Promise<UserRow> {
  const user = await currentUser();
  if (!user) throw new AuthError("Belum login.", 401);
  return user;
}
