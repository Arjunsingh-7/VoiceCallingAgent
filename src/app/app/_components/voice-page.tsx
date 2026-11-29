"use client";

import { useEffect } from "react";

/**
 * Pages that open a Vapi voice call (test call, voice studio, /demo) need a wider Content-Security-Policy
 * (Vapi + Daily). The browser keeps the policy of the page that was loaded first, so after an in-app link
 * (client-side navigation) the call is blocked. This reloads the page once so its own policy applies.
 */
export function FreshDocument() {
  useEffect(() => {
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (nav && new URL(nav.name).pathname !== window.location.pathname) window.location.reload();
    } catch {
      /* old browser: nothing to do */
    }
  }, []);
  return null;
}

/**
 * Asks for the microphone before a call starts, so a blocked or missing microphone gives a clear message
 * instead of a silent call. Returns null when the microphone works.
 */
export async function checkMicrophone(): Promise<string | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return "This browser cannot use the microphone here. Open the app over https (or localhost) in Chrome, Edge or Safari.";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    stream.getTracks().forEach((t) => t.stop());
    return null;
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      return "Microphone is blocked. Click the lock icon in the address bar → Microphone → Allow, then reload the page and try again. (On a Mac also check System Settings → Privacy & Security → Microphone for your browser.)";
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found. Connect a microphone or headset and try again.";
    if (name === "NotReadableError" || name === "AbortError") return "The microphone is in use by another app (Zoom, Meet, Teams…). Close it and try again.";
    return "The microphone could not be started. Reload the page and try again.";
  }
}
