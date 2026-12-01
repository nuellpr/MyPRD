"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton({
  variant = "default",
  onBeforeLogout,
}: {
  variant?: "default" | "compact" | "icon";
  onBeforeLogout?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    if (busy) return;
    setBusy(true);
    onBeforeLogout?.();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  const icon = (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={() => void logout()}
        disabled={busy}
        title="Keluar akun"
        aria-label="Keluar akun"
        className="group grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/5 text-white/75 transition hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-50"
      >
        {icon}
      </button>
    );
  }

  if (variant === "compact") {
    return (
      <button
        type="button"
        onClick={() => void logout()}
        disabled={busy}
        title="Keluar akun"
        aria-label="Keluar akun"
        className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 px-2.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
      >
        {icon}
        <span className="hidden sm:inline">{busy ? "Keluar..." : "Keluar"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void logout()}
      disabled={busy}
      className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 px-3 py-2 text-sm text-slate-300 transition hover:-translate-y-0.5 hover:border-red-500/60 hover:text-red-300 active:translate-y-0 disabled:opacity-50"
    >
      {icon}
      <span>{busy ? "Keluar..." : "Keluar"}</span>
    </button>
  );
}
