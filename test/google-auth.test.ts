import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.AUTH_SECRET = "x".repeat(40);
  process.env.GOOGLE_CLIENT_ID = "client-123.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  process.env.APP_URL = "https://app.example.com";
});

describe("Continue with Google", () => {
  it("builds a PKCE + nonce consent URL with the right redirect", async () => {
    const { startGoogleAuth, readGoogleState, googleAuthConfigured } = await import("@/lib/auth/google");
    expect(googleAuthConfigured()).toBe(true);
    const { url, cookie } = await startGoogleAuth({ intent: "signup", next: "/app/agents", industry: "travel" });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("redirect_uri")).toBe("https://app.example.com/api/auth/google/callback");
    expect(u.searchParams.get("scope")).toBe("openid email profile");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const st = await readGoogleState(cookie);
    expect(st).not.toBeNull();
    expect(st!.state).toBe(u.searchParams.get("state"));
    expect(st!.nonce).toBe(u.searchParams.get("nonce"));
    expect(createHash("sha256").update(st!.verifier).digest("base64url")).toBe(u.searchParams.get("code_challenge"));
    expect(st!.intent).toBe("signup");
    expect(st!.industry).toBe("travel");
    // The verifier never leaves the server in the URL.
    expect(url).not.toContain(st!.verifier);
  });

  it("rejects a tampered or foreign state cookie", async () => {
    const { startGoogleAuth, readGoogleState } = await import("@/lib/auth/google");
    const { cookie } = await startGoogleAuth({ intent: "login", next: "", industry: "" });
    const [h, p, sig] = cookie.split(".");
    expect(await readGoogleState(`${h}.${p}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(await readGoogleState(undefined)).toBeNull();
    const { signSession } = await import("@/lib/auth/session");
    // A session token is signed with the same secret but is not an OAuth state.
    expect(await readGoogleState(await signSession({ sub: "1", org: 1, role: "SUPER_ADMIN", name: "a", v: 0 }))).toBeNull();
  });

  it("only redirects back inside the portal", async () => {
    const { safeNext } = await import("@/lib/auth/issue");
    expect(safeNext("/app/calls")).toBe("/app/calls");
    expect(safeNext("https://evil.com")).toBe("/app");
    expect(safeNext("/app//evil.com")).toBe("/app");
    expect(safeNext("/\\evil.com")).toBe("/app");
  });
});
