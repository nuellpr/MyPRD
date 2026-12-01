"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/components/motion/MotionProvider";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stackLine, TEMPLATES } from "@/lib/templates";
import { IconLayers, IconSettings, IconUser } from "./icons";
import { GlassySidebar } from "./GlassySidebar";
import { LogoutButton } from "./LogoutButton";
import { CountUp } from "./motion/CountUp";

export interface HeaderStats {
  users: number;
  prds: number;
}

const SPRING_NAV = { type: "spring", stiffness: 420, damping: 30 } as const;
const SPRING_BTN = { type: "spring", stiffness: 400, damping: 24 } as const;

export function SiteHeader({
  authed,
  stats,
  floatingDock = true,
}: {
  authed: boolean;
  stats?: HeaderStats;
  floatingDock?: boolean;
}) {
  const pathname = usePathname();
  const reduced = Boolean(useReducedMotion());
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTemplatesOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  function clearCloseTimer() {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function openTemplates() {
    clearCloseTimer();
    setHoveredNav("templates");
    setTemplatesOpen(true);
  }

  function scheduleCloseTemplates() {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setTemplatesOpen(false);
      setHoveredNav((cur) => (cur === "templates" ? null : cur));
    }, 160);
  }

  function closeTemplatesNow() {
    clearCloseTimer();
    setTemplatesOpen(false);
    setHoveredNav(null);
  }

  const activeNav = pathname.startsWith("/templates")
    ? "templates"
    : pathname.startsWith("/komunitas")
      ? "community"
      : null;

  return (
    <>
      <header
        className={`no-print sticky top-0 z-30 border-b transition-colors duration-300 ${
          scrolled
            ? "border-slate-800/80 bg-[#060912]/85 backdrop-blur-md"
            : "border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="group flex items-center gap-2.5 font-semibold tracking-tight">
              <Image
                src="/logo-mark.png"
                alt=""
                width={160}
                height={132}
                sizes="48px"
                priority
                className="float-y logo-glow h-9 w-auto rounded-lg transition-transform duration-300 group-hover:scale-105"
              />
              <span className="text-base font-bold tracking-tight whitespace-nowrap sm:text-lg">
                <span className="text-white">My</span>
                <span className="bg-linear-to-r from-[#4f7cff] via-[#35d6ff] to-[#a78bfa] bg-clip-text text-transparent">
                  PRD
                </span>
              </span>
            </Link>

            {stats ? (
              <div
                className="hidden items-center gap-2 border-l border-slate-800/80 pl-3 xl:flex"
                aria-label="Statistik platform"
              >
                <div className="flex items-center gap-1 rounded-full border border-slate-800/80 bg-slate-900/50 px-2.5 py-0.5 text-[11px] text-slate-300">
                  <IconUser className="h-3 w-3 text-[#35d6ff]" />
                  <CountUp value={stats.users} compact className="font-semibold text-white" />
                </div>
                <div className="flex items-center gap-1 rounded-full border border-slate-800/80 bg-slate-900/50 px-2.5 py-0.5 text-[11px] text-slate-300">
                  <IconLayers className="h-3 w-3 text-[#a78bfa]" />
                  <CountUp value={stats.prds} compact className="font-semibold text-white" />
                </div>
              </div>
            ) : null}
          </div>

          {/* Center Animated Greptile-style Nav Pill + Template Mega Dropdown */}
          <nav
            aria-label="Navigasi utama"
            onMouseLeave={() => {
              setHoveredNav(null);
              scheduleCloseTemplates();
            }}
            className="relative hidden items-center gap-1 rounded-full border border-slate-800/75 bg-[#0a0f20]/75 p-1 text-sm text-slate-300 shadow-lg shadow-black/25 backdrop-blur-md md:flex"
          >
            <Link
              href="/#cara-kerja"
              onMouseEnter={() => {
                setHoveredNav("workflow");
                scheduleCloseTemplates();
              }}
              className="relative px-3.5 py-1.5 transition-colors hover:text-white"
            >
              {hoveredNav === "workflow" ? (
                <motion.span
                  layoutId={reduced ? undefined : "top-nav-hover-pill"}
                  transition={SPRING_NAV}
                  className="absolute inset-0 rounded-full border border-white/10 bg-white/[0.09]"
                />
              ) : null}
              <span className="relative z-10">Cara Kerja</span>
            </Link>

            {/* Template with animated mega-dropdown */}
            <div
              className="relative"
              onMouseEnter={openTemplates}
              onMouseLeave={scheduleCloseTemplates}
            >
              <button
                type="button"
                aria-expanded={templatesOpen}
                aria-haspopup="menu"
                onClick={() => (templatesOpen ? closeTemplatesNow() : openTemplates())}
                className={`relative inline-flex items-center gap-1.5 px-3.5 py-1.5 transition-colors hover:text-white ${
                  activeNav === "templates" || templatesOpen ? "text-white" : ""
                }`}
              >
                {hoveredNav === "templates" || templatesOpen ? (
                  <motion.span
                    layoutId={reduced ? undefined : "top-nav-hover-pill"}
                    transition={SPRING_NAV}
                    className="absolute inset-0 rounded-full border border-white/10 bg-white/[0.09]"
                  />
                ) : null}
                {activeNav === "templates" ? (
                  <motion.span
                    layoutId={reduced ? undefined : "top-nav-active-bar"}
                    transition={SPRING_NAV}
                    className="absolute right-3.5 bottom-0.5 left-3.5 h-0.5 rounded-full bg-linear-to-r from-[#4f7cff] via-[#35d6ff] to-[#a78bfa]"
                  />
                ) : null}
                <span className="relative z-10">Template</span>
                <motion.svg
                  viewBox="0 0 16 16"
                  className="relative z-10 h-3.5 w-3.5 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  animate={{ rotate: templatesOpen ? 180 : 0 }}
                  transition={{ duration: reduced ? 0.01 : 0.2 }}
                  aria-hidden="true"
                >
                  <path d="m4 6 4 4 4-4" />
                </motion.svg>
              </button>

              <AnimatePresence>
                {templatesOpen ? (
                  <motion.div
                    role="menu"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
                    animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
                    transition={reduced ? { duration: 0.01 } : SPRING_NAV}
                    onMouseEnter={openTemplates}
                    onMouseLeave={scheduleCloseTemplates}
                    className="absolute top-full left-1/2 z-50 mt-2.5 w-[540px] max-w-[90vw] -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b1022]/95 p-3 shadow-2xl shadow-black/70 backdrop-blur-xl"
                  >
                    <div className="mb-2 flex items-center justify-between px-2 pt-0.5">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7fe3ff]">
                        Starter Kit Template
                      </span>
                      <span className="text-[11px] text-slate-400">{TEMPLATES.length} stack siap pakai</span>
                    </div>

                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {TEMPLATES.map((tpl, idx) => (
                        <motion.div
                          key={tpl.slug}
                          initial={reduced ? undefined : { opacity: 0, y: 6 }}
                          animate={reduced ? undefined : { opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, delay: reduced ? 0 : idx * 0.03 }}
                        >
                          <Link
                            role="menuitem"
                            href={`/templates/${tpl.slug}`}
                            onClick={closeTemplatesNow}
                            className="group block rounded-xl border border-transparent bg-slate-900/55 p-2.5 transition hover:border-[#35d6ff]/40 hover:bg-[#101936]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white transition-colors group-hover:text-[#7fe3ff]">
                                {tpl.name}
                              </span>
                              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                {tpl.price}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{tpl.tagline}</p>
                            <p className="mt-1 truncate font-mono text-[10px] text-slate-500">
                              {stackLine(tpl)}
                            </p>
                          </Link>
                        </motion.div>
                      ))}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/90 px-2 pt-2.5 text-xs">
                      <span className="text-slate-400">Salin prompt &amp; scaffold codebase otomatis</span>
                      <Link
                        href="/templates"
                        onClick={closeTemplatesNow}
                        className="font-semibold text-[#35d6ff] hover:underline"
                      >
                        Lihat semua template →
                      </Link>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            <Link
              href="/komunitas"
              onMouseEnter={() => {
                setHoveredNav("community");
                scheduleCloseTemplates();
              }}
              className={`relative px-3.5 py-1.5 transition-colors hover:text-white ${
                activeNav === "community" ? "text-white" : ""
              }`}
            >
              {hoveredNav === "community" ? (
                <motion.span
                  layoutId={reduced ? undefined : "top-nav-hover-pill"}
                  transition={SPRING_NAV}
                  className="absolute inset-0 rounded-full border border-white/10 bg-white/[0.09]"
                />
              ) : null}
              {activeNav === "community" ? (
                <motion.span
                  layoutId={reduced ? undefined : "top-nav-active-bar"}
                  transition={SPRING_NAV}
                  className="absolute right-3.5 bottom-0.5 left-3.5 h-0.5 rounded-full bg-linear-to-r from-[#4f7cff] via-[#35d6ff] to-[#a78bfa]"
                />
              ) : null}
              <span className="relative z-10">Komunitas</span>
            </Link>

            <Link
              href="/#harga"
              onMouseEnter={() => {
                setHoveredNav("pricing");
                scheduleCloseTemplates();
              }}
              className="relative px-3.5 py-1.5 transition-colors hover:text-white"
            >
              {hoveredNav === "pricing" ? (
                <motion.span
                  layoutId={reduced ? undefined : "top-nav-hover-pill"}
                  transition={SPRING_NAV}
                  className="absolute inset-0 rounded-full border border-white/10 bg-white/[0.09]"
                />
              ) : null}
              <span className="relative z-10">Harga</span>
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {authed ? (
              <>
                <motion.div
                  whileHover={reduced ? undefined : { rotate: 45, scale: 1.06 }}
                  whileTap={reduced ? undefined : { scale: 0.94 }}
                  transition={SPRING_BTN}
                >
                  <Link
                    href="/settings"
                    aria-label="Pengaturan"
                    title="Pengaturan"
                    className="grid h-9 w-9 place-items-center rounded-lg border border-slate-800/80 bg-slate-900/50 text-slate-400 transition hover:border-slate-600 hover:text-white"
                  >
                    <IconSettings className="h-4 w-4" />
                  </Link>
                </motion.div>
                <LogoutButton variant="compact" />
                <motion.div
                  whileHover={reduced ? undefined : { scale: 1.04, y: -1 }}
                  whileTap={reduced ? undefined : { scale: 0.96 }}
                  transition={SPRING_BTN}
                >
                  <Link
                    href="/dashboard"
                    className="btn-shine inline-block whitespace-nowrap rounded-full bg-linear-to-r from-[#4f7cff] via-[#35d6ff] to-[#a78bfa] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 sm:text-sm"
                  >
                    Dashboard
                  </Link>
                </motion.div>
              </>
            ) : (
              <>
                <motion.div
                  whileHover={reduced ? undefined : { scale: 1.04, y: -1 }}
                  whileTap={reduced ? undefined : { scale: 0.96 }}
                  transition={SPRING_BTN}
                >
                  <Link
                    href="/login"
                    className="inline-block whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900/60 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#35d6ff]/60 hover:text-white sm:px-4 sm:text-sm"
                  >
                    Masuk
                  </Link>
                </motion.div>
                <motion.div
                  whileHover={reduced ? undefined : { scale: 1.04, y: -1 }}
                  whileTap={reduced ? undefined : { scale: 0.96 }}
                  transition={SPRING_BTN}
                >
                  <Link
                    href="/register"
                    className="btn-shine inline-block whitespace-nowrap rounded-full bg-linear-to-r from-[#4f7cff] via-[#35d6ff] to-[#a78bfa] px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 sm:px-4 sm:text-sm"
                  >
                    Mulai Gratis
                  </Link>
                </motion.div>
              </>
            )}
          </div>
        </div>
      </header>

      <GlassySidebar
        authed={authed}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        floatingDock={floatingDock}
      />
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="no-print relative bg-[#060912]">
      <div
        aria-hidden
        className="text-shimmer h-px w-full bg-linear-to-r from-transparent via-[#35d6ff]/50 to-transparent"
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2">
          <span>Product by</span>
          <span className="font-semibold text-slate-200">MyPRD</span>
          <span className="text-slate-600">·</span>
          <span>© {new Date().getFullYear()}</span>
        </p>
        <p className="flex flex-wrap items-center gap-5">
          <Link href="/templates" className="transition hover:text-white">
            Template
          </Link>
          <Link href="/komunitas" className="transition hover:text-white">
            Komunitas
          </Link>
          <Link href="/privacy" className="transition hover:text-white">
            Privasi
          </Link>
          <Link href="/terms" className="transition hover:text-white">
            Ketentuan
          </Link>
          <a
            href="https://discord.gg/yVQWsrQDbM"
            target="_blank"
            rel="noreferrer"
            className="transition hover:text-[#35d6ff]"
          >
            Discord
          </a>
        </p>
      </div>
    </footer>
  );
}
