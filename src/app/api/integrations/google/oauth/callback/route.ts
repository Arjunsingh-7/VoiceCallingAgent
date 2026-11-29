import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth/guard";
import { exchangeGoogleCode } from "@/lib/integrations/google-sheets";
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH, readState } from "@/lib/integrations/oauth-state";
import { storeGoogleConnection } from "@/lib/integrations/store";
import { ADMINS } from "@/lib/roles";
import { siteUrl } from "@/lib/site";
import { forOrg } from "@/lib/tenant";

/**
 * Google returns here after consent. The state must be ours (HMAC), unexpired, match the nonce cookie of
 * this browser and the same signed-in admin. The refresh token is stored encrypted on the integration.
 */
export const dynamic = "force-dynamic";

function finish(status: string, integrationId?: string) {
  const q = new URLSearchParams({ google: status, ...(integrationId ? { integration: integrationId } : {}) });
  const res = NextResponse.redirect(`${siteUrl()}/app/intelligence/integrations?${q}`);
  res.cookies.set(OAUTH_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: OAUTH_COOKIE_PATH, maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${siteUrl()}/login`);
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return finish(p.get("error") === "access_denied" ? "denied" : "error");
  const state = readState(p.get("state"), req.cookies.get(OAUTH_COOKIE)?.value);
  if (!state || state.o !== user.orgId || state.u !== user.id || !ADMINS.includes(user.role)) return finish("error");
  const code = p.get("code");
  if (!code || code.length > 2000) return finish("error");
  try {
    const { refreshToken, email } = await exchangeGoogleCode(code, `${siteUrl()}/api/integrations/google/oauth/callback`);
    const id = await storeGoogleConnection({ id: user.orgId, db: forOrg(user.orgId) }, { integrationId: state.i ?? null, refreshToken, email });
    await audit(user.orgId, user.id, "integration.google_connected", "Integration", id, { email });
    return finish("connected", id);
  } catch (e) {
    console.warn("[google oauth]", e instanceof Error ? e.message : e);
    return finish("error");
  }
}
