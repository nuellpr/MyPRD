"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// Tipe minimal Web Speech API (tidak ada di lib.dom TS).
interface SpeechResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechResultEventLike {
  resultIndex: number;
  results: SpeechResultLike[];
}
interface SpeechErrorEventLike {
  error?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (
    (w.SpeechRecognition as SpeechRecognitionCtor) ??
    (w.webkitSpeechRecognition as SpeechRecognitionCtor) ??
    null
  );
}

function mapRecognitionError(code?: string): string {
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "Izin mikrofon ditolak. Klik ikon gembok di address bar browser untuk mengizinkan mikrofon, lalu coba lagi.";
  }
  if (code === "audio-capture") {
    return "Mikrofon tidak terdeteksi. Pastikan mikrofon terhubung dan tidak sedang dipakai aplikasi lain.";
  }
  if (code === "no-speech") {
    return "Suara belum terdengar. Coba bicara lebih dekat ke mikrofon.";
  }
  if (code === "network") {
    return "Layanan dikte suara browser gagal terhubung (sering diblokir di Edge/Brave — coba pakai Google Chrome atau cek koneksi).";
  }
  return "Dikte suara gagal dimulai. Coba lagi atau gunakan Google Chrome.";
}

export function DictationButton({
  onText,
  onInterim,
  onError,
  lang = "id-ID",
}: {
  onText: (text: string) => void;
  onInterim?: (text: string) => void;
  onError?: (message: string) => void;
  lang?: string;
}) {
  const supported = useSyncExternalStore(
    () => () => {},
    () => getSpeechRecognition() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const recognizerRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef(false);
  const flushedOnStopRef = useRef(false);
  const startingRef = useRef(false);
  const interimRef = useRef("");
  const langFallbackTriedRef = useRef(false);

  const onTextRef = useRef(onText);
  const onInterimRef = useRef(onInterim);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onTextRef.current = onText;
    onInterimRef.current = onInterim;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    return () => {
      try {
        recognizerRef.current?.stop();
      } catch {
        // abaikan — recognizer mungkin belum start
      }
    };
  }, []);

  function flushInterim(): boolean {
    const pending = interimRef.current.trim();
    interimRef.current = "";
    onInterimRef.current?.("");
    if (pending) {
      onTextRef.current(pending);
      return true;
    }
    return false;
  }

  function startRecognition(targetLang: string) {
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = targetLang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript ?? "";
        if (event.results[i].isFinal) finalText += piece;
        else interimText += piece;
      }

      if (finalText.trim()) {
        if (manualStopRef.current && flushedOnStopRef.current) {
          flushedOnStopRef.current = false;
        } else {
          onTextRef.current(finalText.trim());
        }
        interimRef.current = "";
        onInterimRef.current?.("");
      }

      const cleanedInterim = interimText.trim();
      interimRef.current = cleanedInterim;
      onInterimRef.current?.(cleanedInterim);
    };

    rec.onerror = (event) => {
      const code = event?.error;
      if (manualStopRef.current && code === "aborted") {
        return;
      }
      if (
        code === "language-not-supported" &&
        !langFallbackTriedRef.current &&
        targetLang !== "en-US"
      ) {
        langFallbackTriedRef.current = true;
        recognizerRef.current = null;
        startRecognition("en-US");
        return;
      }
      onErrorRef.current?.(mapRecognitionError(code));
      flushInterim();
      recognizerRef.current = null;
      setListening(false);
    };

    rec.onend = () => {
      flushInterim();
      recognizerRef.current = null;
      setListening(false);
    };

    recognizerRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      onErrorRef.current?.("Dikte suara gagal dimulai. Coba lagi atau gunakan Google Chrome.");
      recognizerRef.current = null;
      setListening(false);
    }
  }

  async function toggle() {
    if (listening) {
      manualStopRef.current = true;
      try {
        recognizerRef.current?.stop();
      } finally {
        flushedOnStopRef.current = flushInterim();
        setListening(false);
      }
      return;
    }

    if (startingRef.current) return;

    if (!supported) {
      onErrorRef.current?.(
        "Browser ini belum mendukung dikte suara. Gunakan Google Chrome atau Edge versi terbaru.",
      );
      return;
    }

    onErrorRef.current?.("");
    manualStopRef.current = false;
    flushedOnStopRef.current = false;
    langFallbackTriedRef.current = false;
    startingRef.current = true;

    try {
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((track) => track.stop());
        } catch (err) {
          const name = err instanceof Error ? err.name : "";
          if (name === "NotAllowedError" || name === "PermissionDeniedError") {
            onErrorRef.current?.(
              "Izin mikrofon ditolak. Klik ikon gembok di address bar untuk mengizinkan mikrofon, lalu coba lagi.",
            );
          } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            onErrorRef.current?.("Mikrofon tidak ditemukan di perangkat ini.");
          } else if (name === "NotReadableError") {
            onErrorRef.current?.("Mikrofon sedang dipakai aplikasi lain.");
          } else {
            onErrorRef.current?.("Tidak dapat mengakses mikrofon perangkat.");
          }
          return;
        }
      }

      startRecognition(lang);
    } finally {
      startingRef.current = false;
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      title={
        listening
          ? "Berhenti mendengarkan"
          : `Bicara — isi ide dengan suara (${lang === "en-US" ? "English" : "Bahasa Indonesia"})`
      }
      aria-label={listening ? "Berhenti mendengarkan" : "Bicara"}
      aria-pressed={listening}
      className={`relative grid h-9 w-9 place-items-center rounded-full border transition ${
        listening
          ? "border-rose-500/70 bg-rose-500/20 text-rose-300"
          : "border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-[#35d6ff]/60 hover:text-white"
      }`}
    >
      {listening ? (
        <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-rose-500/30" />
      ) : null}
      {listening ? (
        <svg viewBox="0 0 24 24" className="relative h-4 w-4" fill="currentColor" aria-hidden="true">
          <rect x="7" y="7" width="10" height="10" rx="2" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="relative h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" />
        </svg>
      )}
    </button>
  );
}
