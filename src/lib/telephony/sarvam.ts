/**
 * Sarvam AI text-to-speech (Bulbul) as a Vapi "custom-voice". Vapi POSTs
 * `{ message: { type: "voice-request", text, sampleRate } }` and expects raw PCM back: mono, 16-bit
 * little-endian, at exactly `sampleRate`. Sarvam returns base64 WAV files (max 2,500 characters per request),
 * so long text is split, each WAV's header is parsed off and the PCM is joined.
 *
 * Sarvam API: POST https://api.sarvam.ai/text-to-speech, header `api-subscription-key`.
 */

export const SARVAM_URL = process.env.SARVAM_API_BASE?.trim() || "https://api.sarvam.ai";
export const SARVAM_MAX_CHARS = 2500;
export const SAMPLE_RATES = [8000, 16000, 22050, 24000] as const;
export const SARVAM_SPEAKERS = ["shubh", "aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya"] as const;
// Only bulbul:v3: the speaker ids above are v3 voices (v4-flash uses persona ids and returns 400 for these).
export const SARVAM_MODELS = ["bulbul:v3"] as const;
export const SARVAM_LANGUAGES = ["hi-IN", "en-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"] as const;

export type SarvamSpeaker = (typeof SARVAM_SPEAKERS)[number];
export type SarvamModel = (typeof SARVAM_MODELS)[number];
export type SarvamLanguage = (typeof SARVAM_LANGUAGES)[number];

const pick = <T extends string>(list: readonly T[], v: string | null | undefined, fallback: T): T => (v && (list as readonly string[]).includes(v) ? (v as T) : fallback);
export const speakerOf = (v?: string | null) => pick(SARVAM_SPEAKERS, v?.toLowerCase(), "shubh");
export const modelOf = (v?: string | null) => pick(SARVAM_MODELS, v, "bulbul:v3");
export const languageOf = (v?: string | null) => pick(SARVAM_LANGUAGES, v, "hi-IN");
/** Sarvam accepts pace 0.5–2.0; the app offers 0.75–1.5. */
export const paceOf = (v?: string | null) => { const n = Number(v); return Number.isFinite(n) && v ? Math.min(1.5, Math.max(0.75, n)) : 1; };
export const validRate = (n: unknown): n is (typeof SAMPLE_RATES)[number] => (SAMPLE_RATES as readonly number[]).includes(n as number);

/** Split text into pieces of at most `max` characters, at sentence ends (. ? ! । ॥), else at spaces. */
export function splitText(text: string, max = SARVAM_MAX_CHARS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const out: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(...[".", "?", "!", "।", "॥"].map((p) => window.lastIndexOf(p)));
    if (cut < max * 0.5) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = max - 1;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export type Wav = { sampleRate: number; channels: number; bitsPerSample: number; format: number; pcm: Buffer };

/** Parse a RIFF/WAVE file: walk the chunks, read "fmt " and return the "data" chunk. */
export function parseWav(buf: Buffer): Wav {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("Not a WAV file");
  let off = 12;
  let fmt: Omit<Wav, "pcm"> | null = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    let size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      if (size < 16 || body + 16 > buf.length) throw new Error("Bad WAV fmt chunk");
      fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bitsPerSample: buf.readUInt16LE(body + 14) };
    } else if (id === "data") {
      if (!fmt) throw new Error("WAV data before fmt");
      // Streamed WAVs may carry 0 or 0xFFFFFFFF as the size: take the rest of the file.
      if (size === 0 || size === 0xffffffff || body + size > buf.length) size = buf.length - body;
      return { ...fmt, pcm: buf.subarray(body, body + size - (size % 2)) };
    }
    off = body + size + (size % 2); // chunks are word-aligned
  }
  throw new Error("WAV has no data chunk");
}

/** Turn any 16-bit PCM WAV into mono 16-bit at `rate` (downmix, linear resample if needed). */
export function toMonoPcm16(w: Wav, rate: number): Buffer {
  if (w.format !== 1 && w.format !== 0xfffe) throw new Error(`Unsupported WAV encoding ${w.format}`);
  if (w.bitsPerSample !== 16) throw new Error(`Unsupported WAV bit depth ${w.bitsPerSample}`);
  const ch = Math.max(1, w.channels);
  const frames = Math.floor(w.pcm.length / (2 * ch));
  let mono: Int16Array;
  if (ch === 1) {
    mono = new Int16Array(frames);
    for (let i = 0; i < frames; i++) mono[i] = w.pcm.readInt16LE(i * 2);
  } else {
    mono = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < ch; c++) sum += w.pcm.readInt16LE((i * ch + c) * 2);
      mono[i] = Math.round(sum / ch);
    }
  }
  if (w.sampleRate !== rate && frames > 0) {
    const outLen = Math.max(1, Math.round((frames * rate) / w.sampleRate));
    const out = new Int16Array(outLen);
    const step = w.sampleRate / rate;
    for (let i = 0; i < outLen; i++) {
      const pos = i * step;
      const j = Math.floor(pos);
      const t = pos - j;
      const a = mono[Math.min(j, frames - 1)];
      const b = mono[Math.min(j + 1, frames - 1)];
      out[i] = Math.round(a + (b - a) * t);
    }
    mono = out;
  }
  return Buffer.from(mono.buffer, mono.byteOffset, mono.byteLength);
}

export class SarvamError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Synthesize `text` with Sarvam and return raw mono PCM16 LE at `sampleRate`. The key is never logged. */
export async function sarvamPcm(input: {
  apiKey: string;
  text: string;
  sampleRate: number;
  speaker: SarvamSpeaker;
  model: SarvamModel;
  language: SarvamLanguage;
  pace?: number;
  fetchImpl?: typeof fetch;
}): Promise<Buffer> {
  const parts = splitText(input.text);
  const pcm: Buffer[] = [];
  for (const text of parts) {
    let res: Response;
    try {
      res = await (input.fetchImpl ?? fetch)(`${SARVAM_URL}/text-to-speech`, {
        method: "POST",
        headers: { "api-subscription-key": input.apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          language_code: input.language,
          pace: input.pace ?? 1,
          model: input.model,
          speaker: input.speaker,
          speech_sample_rate: input.sampleRate,
          output_audio_codec: "wav",
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
    } catch (e) {
      throw new SarvamError(`Sarvam unreachable: ${e instanceof Error ? e.message : "network error"}`, 502);
    }
    const raw = await res.text();
    let j: { audios?: string[]; error?: { message?: string } | string; message?: string } = {};
    try {
      j = raw ? JSON.parse(raw) : {};
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok || !Array.isArray(j.audios) || !j.audios.length) {
      const msg = typeof j.error === "string" ? j.error : j.error?.message ?? j.message ?? raw.slice(0, 160);
      throw new SarvamError(`Sarvam ${res.status}: ${msg}`, res.ok ? 502 : res.status);
    }
    for (const b64 of j.audios) {
      const bytes = Buffer.from(b64, "base64");
      // A WAV is parsed; anything else is taken as raw 16-bit mono PCM at the requested rate.
      pcm.push(bytes.toString("ascii", 0, 4) === "RIFF" ? toMonoPcm16(parseWav(bytes), input.sampleRate) : bytes.subarray(0, bytes.length - (bytes.length % 2)));
    }
  }
  return Buffer.concat(pcm);
}
