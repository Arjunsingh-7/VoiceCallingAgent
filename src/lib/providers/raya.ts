import "server-only";
import { ProviderError, classifyFailure } from "./failover";
import { splitRayaPhone } from "./raya-phone";

/**
 * Raya Voice AI (console.getraya.app / v1.getraya.app/api) — third voice provider, built for India (+91) calling.
 * Outbound: POST {base}/call with X-API-Key.
 * Status/Details: GET {base}/call/{call_id} with X-API-Key.
 */

export type RayaCallResponse = {
  id?: string;
  call_id?: string;
  status?: string;
  duration_seconds?: number;
  duration?: number;
  recording_url?: string;
  transcript?: unknown;
  ended_reason?: string;
  error?: string;
  message?: string;
  data?: { id?: string; call_id?: string; status?: string };
};

export async function createRayaCall(input: {
  apiKey: string | null;
  baseUrl: string;
  agentId: string;
  phoneNumber: string;
  countryCode?: string;
  timezone?: string;
}): Promise<{ id: string; status?: string }> {
  const key = input.apiKey?.trim();
  if (!key) throw new ProviderError("No Raya API key saved for this account", "raya", "auth");
  const base = input.baseUrl.replace(/\/$/, "");
  if (!/^https:\/\//.test(base) && !/^http:\/\/localhost/.test(base)) {
    throw new ProviderError("Raya base URL must start with https://", "raya", "request");
  }
  const { countryCode, toNumber } = splitRayaPhone(input.phoneNumber, input.countryCode ?? "91");
  let res: Response;
  try {
    res = await fetch(`${base}/call`, {
      method: "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        agent_id: input.agentId,
        to_number: toNumber,
        country_code: countryCode,
        timezone: input.timezone || "Asia/Kolkata",
      }),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch (e) {
    throw new ProviderError(`Raya unreachable: ${e instanceof Error ? e.message : "network error"}`, "raya", "down", 0);
  }
  const text = await res.text();
  let j: RayaCallResponse = {};
  try {
    j = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON error page */
  }
  const id = j.id ?? j.call_id ?? j.data?.id ?? j.data?.call_id;
  if (!res.ok || !id) {
    const detail = j.message ?? j.error ?? text.slice(0, 200);
    const msg = `Raya ${res.status}: ${detail}`;
    throw new ProviderError(msg, "raya", res.ok ? "request" : classifyFailure(res.status, detail), res.status);
  }
  return { id: String(id), status: j.status ?? j.data?.status ?? "queued" };
}

export async function fetchRayaCall(input: { apiKey: string | null; baseUrl: string; callId: string }): Promise<RayaCallResponse | null> {
  const key = input.apiKey?.trim();
  if (!key) return null;
  const base = input.baseUrl.replace(/\/$/, "");
  if (!/^https:\/\//.test(base)) return null;
  try {
    const res = await fetch(`${base}/call/${encodeURIComponent(input.callId)}`, {
      headers: { "X-API-Key": key },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as RayaCallResponse | null;
  } catch {
    return null;
  }
}
