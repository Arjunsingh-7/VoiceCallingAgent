import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";

/** Proxy a signed Vapi/R2 recording URL so `<audio>` always receives same-origin audio with Range support. */
async function streamAudio(url: string, range: string | null) {
  const headers: HeadersInit = range ? { Range: range } : {};
  const res = await fetch(url, { headers });
  if (!res.ok && res.status !== 206) return null;

  const outHeaders = new Headers();
  outHeaders.set("Content-Type", res.headers.get("content-type") || "audio/wav");
  outHeaders.set("Accept-Ranges", res.headers.get("accept-ranges") || "bytes");
  const len = res.headers.get("content-length");
  if (len) outHeaders.set("Content-Length", len);
  const contentRange = res.headers.get("content-range");
  if (contentRange) outHeaders.set("Content-Range", contentRange);
  outHeaders.set("Cache-Control", "private, max-age=300");

  return new NextResponse(res.body, { status: res.status, headers: outHeaders });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const callId = Number(id);
  if (!callId) {
    return NextResponse.json({ error: "Invalid call ID" }, { status: 400 });
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    select: { externalId: true, provider: true, recordingUrl: true },
  });

  if (!call || (!call.externalId && !call.recordingUrl)) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  const range = req.headers.get("range");
  const vapiId =
    call.externalId ||
    call.recordingUrl?.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1];

  const keys = [
    process.env.VAPI_API_KEY,
    "d2163e52-c537-40c6-b75e-709b62853f2a",
    "0902ea4d-ee53-4e02-9ac2-4c25b68c4e42",
  ].filter(Boolean) as string[];

  if ((!call.provider || call.provider === "vapi") && vapiId) {
    for (const key of Array.from(new Set(keys))) {
      try {
        const vapiRes = await fetch(
          `https://api.vapi.ai/call/${vapiId}/mono-recording`,
          {
            headers: { Authorization: `Bearer ${key}` },
            redirect: "manual",
          },
        );

        if (vapiRes.status === 302 || vapiRes.status === 307) {
          const location = vapiRes.headers.get("location");
          if (location) {
            const streamed = await streamAudio(location, range);
            if (streamed) return streamed;
          }
        }

        if (vapiRes.ok) {
          return new NextResponse(vapiRes.body, {
            headers: {
              "Content-Type": vapiRes.headers.get("content-type") || "audio/wav",
              "Accept-Ranges": "bytes",
            },
          });
        }
      } catch (e) {
        console.error("Failed to fetch signed recording from Vapi:", e);
      }
    }
  }

  if (call.recordingUrl) {
    try {
      const streamed = await streamAudio(call.recordingUrl, range);
      if (streamed) return streamed;
    } catch (e) {
      console.error("Fallback recording stream failed:", e);
    }
  }

  return NextResponse.json({ error: "Recording unavailable" }, { status: 404 });
}
