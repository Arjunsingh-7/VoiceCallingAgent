import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { randomToken } from "@/lib/crypto";
import { googleAuthUrl, googleOAuthConfigured } from "@/lib/integrations/google-sheets";
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH, signState } from "@/lib/integrations/oauth-state";
import { ADMINS } from "@/lib/roles";
import { siteUrl } from "@/lib/site";
import { forOrg } from "@/lib/tenant";

/** "Connect with Google" for Google Sheets sync (workspace admins). Redirects to Google's consent screen. */
export const dynamic = "force-dynamic";

const back = (status: string) => NextResponse.redirect(`${siteUrl()}/app/intelligence/integrations?google=${status}`);

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${siteUrl()}/login`);
  if (!ADMINS.includes(user.role)) return back("forbidden");
  try {
    await requireEntitlement(user.orgId, "integrations");
  } catch (e) {
    if (e instanceof PlanRequiredError) return back("plan");
    throw e;
  }
  if (!googleOAuthConfigured()) return back("not_configured");

  let integrationId: string | null = null;
  const raw = req.nextUrl.searchParams.get("integration");
  if (raw) {
    if (!z.string().uuid().safeParse(raw).success) return back("error");
    const i = await forOrg(user.orgId).integration.findUnique({ where: { id: raw }, select: { id: true, type: true, deletedAt: true } });
    if (!i || i.deletedAt || i.type !== "google_sheets") return back("error");
    integrationId = i.id;
  }

  const nonce = randomToken(18);
  const state = signState({ o: user.orgId, u: user.id, i: integrationId, n: nonce, exp: Date.now() + 10 * 60_000 });
  const res = NextResponse.redirect(googleAuthUrl(state, `${siteUrl()}/api/integrations/google/oauth/callback`));
  res.cookies.set(OAUTH_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: OAUTH_COOKIE_PATH, maxAge: 600 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
