"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import type WaveSurfer from "wavesurfer.js";

/** Waveform colours come from the portal theme tokens (canvas drawing cannot use CSS variables directly). */
function waveColors(el: HTMLElement) {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { waveColor: v("--chart-bar-muted", "#46535b"), progressColor: v("--chart-lime", "#b7f34a"), cursorColor: v("--chart-lime", "#b7f34a") };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Call recording with a waveform (Wavesurfer.js). The audio comes through this site's own
 * /api/recordings/<id> proxy: the page may only connect to itself (CSP), and only this workspace's
 * calls are served.
 */
export function RecordingPlayer({ callId }: { callId: number }) {
  const box = useRef<HTMLDivElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [error, setError] = useState("");
  const src = `/api/recordings/${callId}`;

  useEffect(() => {
    let alive = true;
    let instance: WaveSurfer | null = null;
    let offTheme = () => {};
    (async () => {
      const { default: WaveSurferLib } = await import("wavesurfer.js");
      if (!alive || !box.current) return;
      instance = WaveSurferLib.create({
        container: box.current,
        url: src,
        height: 72,
        ...waveColors(box.current),
        cursorWidth: 2,
        barWidth: 3,
        barGap: 2,
        barRadius: 3,
        normalize: true,
      });
      ws.current = instance;
      instance.on("ready", (d) => { setLength(d); setReady(true); });
      instance.on("timeupdate", (t) => setTime(t));
      instance.on("play", () => setPlaying(true));
      instance.on("pause", () => setPlaying(false));
      instance.on("finish", () => setPlaying(false));
      // Re-colour when the user switches between the dark and light portal themes.
      const onTheme = () => { if (box.current) instance?.setOptions(waveColors(box.current)); };
      window.addEventListener("mv-theme", onTheme);
      offTheme = () => window.removeEventListener("mv-theme", onTheme);
      instance.on("error", async () => {
        try {
          const r = await fetch(src);
          if (!r.ok) {
            const j = (await r.json().catch(() => null)) as { upstreamStatus?: number; detail?: string } | null;
            const extra = [j?.upstreamStatus ? `upstream ${j.upstreamStatus}` : "", j?.detail ?? ""].filter(Boolean).join(" · ");
            setError(`The recording could not be loaded (HTTP ${r.status}${extra ? ` · ${extra}` : ""}). It may have expired at the provider.`);
            return;
          }
        } catch {
          // ignore probe error
        }
        setError("The recording waveform could not be rendered.");
      });
    })();
    return () => {
      alive = false;
      offTheme();
      instance?.destroy();
      ws.current = null;
    };
  }, [src]);

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void ws.current?.playPause()}
          disabled={!ready}
          aria-label={playing ? "Pause recording" : "Play recording"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-40"
        >
          {playing ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
        </button>
        <div className="min-w-0 flex-1">
          <div ref={box} className="w-full" aria-label="Recording waveform" />
          {!ready && !error && <div aria-hidden className="h-[72px] animate-pulse rounded-lg bg-subtle" />}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span className="digits text-xs font-medium text-muted">{clock(time)} / {length ? clock(length) : "–:––"}</span>
        <a href={src} download className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Download size={13} /> Download</a>
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-failed">{error}</p>}
    </div>
  );
}
