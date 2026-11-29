"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/util";

export type PortalTheme = "dark" | "light";
const THEME_COOKIE = "mv-theme"; // also read in src/app/app/layout.tsx

/**
 * Sun/moon switch for the portal theme. The server reads the `mv-theme` cookie and renders the right
 * data-theme (no flash); a click flips the attribute at once, saves the cookie for a year and tells
 * canvas-drawn widgets (the recording waveform) to re-read their colours. Several toggles stay in sync.
 */
export function ThemeToggle({ initial, className }: { initial: PortalTheme; className?: string }) {
  const [theme, setTheme] = useState<PortalTheme>(initial);
  useEffect(() => {
    const sync = (e: Event) => setTheme((e as CustomEvent<PortalTheme>).detail);
    window.addEventListener("mv-theme", sync);
    return () => window.removeEventListener("mv-theme", sync);
  }, []);
  const next: PortalTheme = theme === "dark" ? "light" : "dark";

  function toggle() {
    const root = document.querySelector<HTMLElement>(".theme-ops");
    const current: PortalTheme = root?.dataset.theme === "light" ? "light" : "dark";
    const to: PortalTheme = current === "dark" ? "light" : "dark";
    root?.setAttribute("data-theme", to);
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${THEME_COOKIE}=${to}; path=/; max-age=31536000; samesite=lax${secure}`;
    window.dispatchEvent(new CustomEvent<PortalTheme>("mv-theme", { detail: to }));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn("grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-card hover:text-ink", className)}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
