import { NextResponse } from "next/server";
import { openapi } from "@/lib/api/openapi";

/** GET /api/v1/openapi.json — the API description (public: it contains no data). */
export function GET() {
  return NextResponse.json(openapi, { headers: { "Cache-Control": "public, max-age=3600" } });
}
