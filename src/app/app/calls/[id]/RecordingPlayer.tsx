"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, RotateCw } from "lucide-react";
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
 * calls are served. It is fetched once; the same file feeds the waveform and the Download button.
 */
export function RecordingPlayer({ callId }: { callId: number }) {
  const box = useRef<HTMLDivElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [error, setError] = useState("");
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const src = `/api/recordings/${callId}`;

  useEffect(() => {
    let alive = true;
    let instance: WaveSurfer | null = null;
    let blobUrl = "";
    let offTheme = () => {};
    setReady(false);
    setError("");
    (async () => {
      let blob: Blob;
      try {
        const res = await fetch(src, { cache: "no-store" });
        if (!res.ok) {
          if (alive) setError(res.status === 404 ? "No recording is available for this call." : res.status === 401 ? "Sign in again to play the recording." : "The recording could not be loaded from the provider. Try again in a minute.");
          return;
        }
        blob = await res.blob();
      } catch {
        if (alive) setError("The recording could not be loaded. Check your connection and try again.");
        return;
      }
      if (!alive || !box.current) return;
      blobUrl = URL.createObjectURL(blob);
      const ext = blob.type.includes("mpeg") ? "mp3" : blob.type.includes("ogg") ? "ogg" : blob.type.includes("webm") ? "webm" : "wav";
      setFile({ url: blobUrl, name: `call-${callId}.${ext}` });
      const { default: WaveSurferLib } = await import("wavesurfer.js");
      if (!alive || !box.current) return;
      instance = WaveSurferLib.create({
        container: box.current,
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
      instance.on("error", () => setError("This browser could not play the recording. Use Download to open it in a player."));
      // Re-colour when the user switches between the dark and light portal themes.
      const onTheme = () => { if (box.current) instance?.setOptions(waveColors(box.current)); };
      window.addEventListener("mv-theme", onTheme);
      offTheme = () => window.removeEventListener("mv-theme", onTheme);
      // loadBlob decodes the bytes we already have (a fetch of the blob: URL would be blocked by connect-src).
      await instance.loadBlob(blob).catch(() => undefined);
    })();
    return () => {
      alive = false;
      offTheme();
      instance?.destroy();
      ws.current = null;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      setFile(null);
    };
  }, [src, callId, attempt]);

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
          {error && <div aria-hidden className="h-[72px] rounded-lg bg-subtle" />}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span className="digits text-xs font-medium text-muted">{clock(time)} / {length ? clock(length) : "–:––"}</span>
        <a href={file?.url ?? `${src}?download=1`} download={file?.name ?? `call-${callId}.wav`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Download size={13} /> Download</a>
      </div>
      {error && (
        <p role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-failed">
          {error}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex items-center gap-1 text-primary hover:underline"><RotateCw size={13} /> Retry</button>
        </p>
      )}
    </div>
  );
}
