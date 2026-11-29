/**
 * Browser speech helpers for the landing chat widget (Web Speech API). Mirrors the /demo page's helpers,
 * which are private to that component.
 */
export type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

export const recognitionCtor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** False when the page's Permissions-Policy blocks the microphone (voice input would fail with "not-allowed"). */
export function microphoneAllowed(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as unknown as { permissionsPolicy?: { allowsFeature(f: string): boolean }; featurePolicy?: { allowsFeature(f: string): boolean } };
  const policy = d.permissionsPolicy ?? d.featurePolicy;
  try {
    return policy ? policy.allowsFeature("microphone") : true;
  } catch {
    return true;
  }
}

export const isHindi = (t: string) => /[ऀ-ॿ]/.test(t);

function pickVoice(hindi: boolean): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const want = hindi ? ["hi-IN", "hi"] : ["en-IN", "en-GB", "en-US", "en"];
  const score = (v: SpeechSynthesisVoice) => (/(natural|neural|google|online)/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
  for (const l of want) {
    const list = voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(l.toLowerCase()));
    if (list.length) return list.sort((a, b) => score(b) - score(a))[0];
  }
  return null;
}

/** Speak sentence by sentence (long single utterances get cut off in some browsers). */
export function speak(text: string, onStart: () => void, onEnd: () => void) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return onEnd();
  synth.cancel();
  const hindi = isHindi(text);
  const voice = pickVoice(hindi);
  const parts = text.match(/[^.!?।]+[.!?।]*\s*/g)?.map((p) => p.trim()).filter(Boolean) ?? [text];
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? (hindi ? "hi-IN" : "en-IN");
    u.rate = hindi ? 0.95 : 1;
    if (i === 0) u.onstart = onStart;
    if (i === parts.length - 1) { u.onend = onEnd; u.onerror = onEnd; }
    synth.speak(u);
  });
}
