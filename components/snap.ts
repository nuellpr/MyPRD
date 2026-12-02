/**
 * Helper pembayaran Midtrans Snap untuk client component.
 *
 * `snap.js` dimuat sekali saja (idempoten) lalu popup dibuka; hasil pembayaran
 * dilaporkan lewat callback supaya komponen bisa menyegarkan data.
 */

declare global {
  interface Window {
    snap?: { pay: (token: string, callbacks?: Record<string, () => void>) => void };
  }
}

const pendingLoads = new Map<string, Promise<void>>();

export function loadSnapJs(src: string, clientKey?: string): Promise<void> {
  if (window.snap) return Promise.resolve();
  const key = `${src}|${clientKey ?? ""}`;
  const existingPromise = pendingLoads.get(key);
  if (existingPromise) return existingPromise;

  const existingScript = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
  if (existingScript && clientKey && existingScript.dataset.clientKey !== clientKey) {
    existingScript.remove();
  }

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    if (clientKey) script.dataset.clientKey = clientKey;
    script.onload = () => resolve();
    script.onerror = () => {
      pendingLoads.delete(key);
      reject(new Error("Gagal memuat snap.js Midtrans."));
    };
    document.body.appendChild(script);
  });
  pendingLoads.set(key, promise);
  return promise;
}

export async function payWithSnap(
  snapJsUrl: string,
  token: string,
  handlers: { clientKey?: string; onError: (message: string) => void; onSettled: () => void },
): Promise<void> {
  try {
    await loadSnapJs(snapJsUrl, handlers.clientKey);
    if (!window.snap) {
      handlers.onError("Popup pembayaran Midtrans belum siap.");
      return;
    }
    window.snap.pay(token, {
      onSuccess: handlers.onSettled,
      onPending: handlers.onSettled,
      onError: () => handlers.onError("Pembayaran gagal. Coba lagi."),
      onClose: handlers.onSettled,
    });
  } catch {
    handlers.onError("Gagal memuat popup pembayaran Midtrans.");
  }
}
