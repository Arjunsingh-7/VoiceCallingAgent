import { describe, expect, it, vi } from "vitest";
import { languageOf, modelOf, parseWav, sarvamPcm, speakerOf, splitText, toMonoPcm16, validRate } from "../src/lib/telephony/sarvam";

/** A PCM WAV with an extra LIST chunk before "data" (Sarvam-like files can carry metadata chunks). */
function wav(samples: number[], rate: number, channels = 1, extra = true): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(s, i * 2));
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0, "ascii");
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE(rate * channels * 2, 16);
  fmt.writeUInt16LE(channels * 2, 20);
  fmt.writeUInt16LE(16, 22);
  const list = Buffer.concat([Buffer.from("LIST", "ascii"), Buffer.from([3, 0, 0, 0]), Buffer.from("abc"), Buffer.from([0])]); // odd size + pad
  const head = Buffer.alloc(8);
  head.write("data", 0, "ascii");
  head.writeUInt32LE(data.length, 4);
  const body = Buffer.concat([Buffer.from("WAVE", "ascii"), fmt, ...(extra ? [list] : []), head, data]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "ascii");
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}
const samples = (b: Buffer) => Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2));

describe("Sarvam custom voice", () => {
  it("parses the WAV data chunk past metadata chunks", () => {
    const w = parseWav(wav([1, -2, 300, -32768], 16000));
    expect(w.sampleRate).toBe(16000);
    expect(w.channels).toBe(1);
    expect(samples(w.pcm)).toEqual([1, -2, 300, -32768]);
  });
  it("rejects non-WAV input", () => {
    expect(() => parseWav(Buffer.from("hello world, not a wav"))).toThrow(/Not a WAV/);
  });
  it("handles a streamed WAV with an unknown data size", () => {
    const b = wav([5, 6, 7], 8000, 1, false);
    b.writeUInt32LE(0xffffffff, 40);
    expect(samples(parseWav(b).pcm)).toEqual([5, 6, 7]);
  });
  it("downmixes stereo and resamples to the requested rate", () => {
    const stereo = toMonoPcm16(parseWav(wav([100, 300, 200, 400], 16000, 2)), 16000);
    expect(samples(stereo)).toEqual([200, 300]);
    const up = toMonoPcm16(parseWav(wav([0, 1000], 8000)), 16000);
    expect(samples(up)).toEqual([0, 500, 1000, 1000]);
  });
  it("splits long text at sentence ends, every piece ≤ 2,500 characters", () => {
    const sentence = "यह एक लंबा वाक्य है जो बार बार आता है। ";
    const text = sentence.repeat(200);
    const parts = splitText(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(2500);
      expect(p.endsWith("।")).toBe(true);
    }
    expect(parts.join(" ").replace(/\s+/g, "")).toBe(text.replace(/\s+/g, ""));
    expect(splitText("x".repeat(6000)).every((p) => p.length <= 2500)).toBe(true);
    expect(splitText("   ")).toEqual([]);
  });
  it("whitelists speaker, model, language and sample rate", () => {
    expect(speakerOf("Priya")).toBe("priya");
    expect(speakerOf("hacker")).toBe("shubh");
    expect(modelOf("bulbul:v4-flash")).toBe("bulbul:v3");
    expect(modelOf("bulbul:v1")).toBe("bulbul:v3");
    expect(languageOf("ta-IN")).toBe("ta-IN");
    expect(languageOf("xx")).toBe("hi-IN");
    expect(validRate(24000)).toBe(true);
    expect(validRate(44100)).toBe(false);
  });
  it("calls Sarvam once per chunk and joins the PCM, key only in the header", async () => {
    const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      const n = calls.length;
      return new Response(JSON.stringify({ audios: [wav([n, n], 16000).toString("base64")] }), { status: 200 });
    }) as unknown as typeof fetch;
    const pcm = await sarvamPcm({ apiKey: "sk_test_key", text: "नमस्ते। ".repeat(500), sampleRate: 16000, speaker: "priya", model: "bulbul:v3", language: "hi-IN", fetchImpl });
    expect(calls.length).toBe(2);
    expect(calls[0].url).toMatch(/\/text-to-speech$/);
    expect(calls[0].headers["api-subscription-key"]).toBe("sk_test_key");
    expect(calls[0].body).toMatchObject({ speaker: "priya", model: "bulbul:v3", speech_sample_rate: 16000, language_code: "hi-IN", pace: 1 });
    expect(JSON.stringify(calls[0].body)).not.toContain("sk_test_key");
    expect(samples(pcm)).toEqual([1, 1, 2, 2]);
  });
  it("turns a Sarvam error into a SarvamError with its status", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ error: { message: "Invalid API key" } }), { status: 403 })) as unknown as typeof fetch;
    await expect(sarvamPcm({ apiKey: "bad", text: "hi", sampleRate: 8000, speaker: "shubh", model: "bulbul:v3", language: "en-IN", fetchImpl })).rejects.toMatchObject({ status: 403 });
  });
});
