import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { orgKeys } from "@/lib/org";
import { getSettings } from "@/lib/settings";
import { forOrg } from "@/lib/tenant";
import { vapiApi } from "@/lib/vapi";

/**
 * Same-origin proxy for a call recording (the page's CSP only allows connections to this site, and the
 * waveform player needs to fetch the audio). Signed-in users only, and only recordings of their own
 * organization's calls. The upstream URL must be a public https host (no localhost, IPs or private names).
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 60 * 1024 * 1024;

function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return null;
    // IP literals (v4 and v6) are refused: recordings live on provider storage hostnames.
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith("[") || h.includes(":")) return null;
    return u;
  } catch {
    return null;
  }
}

async function fetchRecording(startUrl: URL, rangeHeader: Record<string, string>): Promise<Response | null> {
  let current: URL | null = startUrl;
  for (let i = 0; i < 4 && current; i++) {
    const res: Response = await fetch(current, {
      headers: rangeHeader,
      signal: AbortSignal.timeout(20_000),
      redirect: "manual",
      cache: "no-store",
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      current = loc ? safeUrl(new URL(loc, current).toString()) : null;
      continue;
    }
    return res;
  }
  return null;
}

type VapiCallPayload = {
  recordingUrl?: string;
  artifact?: { recordingUrl?: string; recording?: { mono?: { combinedUrl?: string }; stereoUrl?: string; url?: string } };
};

async function refreshVapiRecordingUrl(orgId: number, externalId: string): Promise<string | null> {
  const [org, s] = await Promise.all([prisma.organization.findUnique({ where: { id: orgId } }), getSettings(orgId)]);
  if (!org) return null;
  const apiKey = orgKeys(org, s).vapiApiKey;
  if (!apiKey) return null;
  const data = await vapiApi<VapiCallPayload>(apiKey, "GET", `/call/${encodeURIComponent(externalId)}`);
  const candidates = [
    data.artifact?.recordingUrl,
    data.recordingUrl,
    data.artifact?.recording?.mono?.combinedUrl,
    data.artifact?.recording?.stereoUrl,
    data.artifact?.recording?.url,
  ];
  return candidates.find((u): u is string => typeof u === "string" && /^https:\/\//.test(u)) ?? null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const call = await forOrg(user.orgId).call.findUnique({
    where: { id },
    select: { recordingUrl: true, provider: true, externalId: true },
  });
  const url = call?.recordingUrl ? safeUrl(call.recordingUrl) : null;
  if (!url) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const range = req.headers.get("range");
  const rangeHeader: Record<string, string> = range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : {};
  let upstream: Response | null = null;
  let fetchErr: string | null = null;
  try {
    upstream = await fetchRecording(url, rangeHeader);
  } catch (e) {
    fetchErr = e instanceof Error ? e.message : "fetch failed";
  }

  // If the stored signed URL expired (or was truncated/rejected), ask Vapi for a fresh recording URL.
  let refreshErr: string | null = null;
  if ((!upstream || !upstream.ok) && call?.provider === "vapi" && call.externalId) {
    try {
      const fresh = await refreshVapiRecordingUrl(user.orgId, call.externalId);
      const freshUrl = fresh ? safeUrl(fresh) : null;
      if (freshUrl) {
        if (fresh && fresh.length <= 600 && fresh !== call.recordingUrl) {
          await forOrg(user.orgId).call.update({ where: { id }, data: { recordingUrl: fresh } }).catch(() => {});
        }
        upstream = await fetchRecording(freshUrl, rangeHeader);
        fetchErr = null;
      } else {
        refreshErr = "no fresh URL from Vapi";
      }
    } catch (e) {
      refreshErr = e instanceof Error ? e.message : "refresh failed";
    }
  }

  if (fetchErr && !upstream) return NextResponse.json({ error: "Recording unavailable", detail: fetchErr }, { status: 502 });
  if (!upstream) return NextResponse.json({ error: "Recording unavailable", detail: "redirect blocked" }, { status: 502 });
  if (!upstream.ok || !upstream.body) {
    const body = await upstream.text().catch(() => "");
    const code = body.match(/<Code>([^<]+)<\/Code>/)?.[1] ?? body.match(/"message"\s*:\s*"([^"]+)"/)?.[1] ?? body.slice(0, 120).replace(/\s+/g, " ").trim();
    return NextResponse.json({ error: "Recording unavailable", upstreamStatus: upstream.status, detail: [code, refreshErr].filter(Boolean).join(" | ") || undefined }, { status: 502 });
  }
  const length = Number(upstream.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return NextResponse.json({ error: "Recording too large" }, { status: 413 });

  const type = upstream.headers.get("content-type") ?? "";
  const headers: Record<string, string> = {
    "Content-Type": /^audio\/|^application\/octet-stream/.test(type) ? type : "audio/wav",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": upstream.headers.get("accept-ranges") ?? "bytes",
  };
  if (length) headers["Content-Length"] = String(length);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers["Content-Range"] = contentRange;
  return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
}
