"use client";

import { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";

/**
 * Safety net after a successful save. Normally the server action re-renders the page with fresh data. In
 * production we have seen Next 15.5 occasionally leave that re-render pending (the page keeps showing old
 * data). The portal layout renders a new `#mv-render` token on every server render; if it has not changed
 * shortly after a save, the page reloads itself and shows the save message again as a toast.
 */
const FLASH = "mv-flash";

const token = () => document.getElementById("mv-render")?.getAttribute("data-t") ?? "";

export async function ensureFreshPage(message: string | undefined, waitMs = 2500) {
  if (typeof document === "undefined") return;
  const before = token();
  if (!before) return;
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 250));
    if (token() !== before) return; // the page re-rendered with fresh data
  }
  try {
    if (message) sessionStorage.setItem(FLASH, message.slice(0, 300));
  } catch {
    /* storage blocked: reload anyway */
  }
  window.location.reload();
}

/** Shows the message saved before a safety-net reload. */
export function FlashToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    try {
      const m = sessionStorage.getItem(FLASH);
      if (m) {
        sessionStorage.removeItem(FLASH);
        setMsg(m);
        const t = window.setTimeout(() => setMsg(null), 5000);
        return () => window.clearTimeout(t);
      }
    } catch {
      /* storage blocked */
    }
  }, []);
  if (!msg) return null;
  return (
    <div role="status" className="fixed bottom-24 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-lg lg:bottom-6">
      <CircleCheck size={16} /> {msg}
    </div>
  );
}
