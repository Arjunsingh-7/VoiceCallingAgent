import Link from "next/link";
import { ArrowRight, LogOut } from "lucide-react";
import { getUser } from "@/lib/auth/guard";
import { googleAuthConfigured } from "@/lib/auth/google";
import { INDUSTRY_IDS } from "@/lib/industries";
import { logout, signupOpen } from "../actions";
import { AuthCard } from "./AuthCard";
import { AuthShell } from "./AuthShell";

/**
 * /login and /signup render the same turning card. Someone who is already signed in is no longer sent
 * straight into the portal: they see who they are signed in as and can continue or sign out first.
 */
export async function AuthPage({ initial, next, industry, error }: { initial: "login" | "signup"; next?: string; industry?: string; error?: string }) {
  const [user, open] = await Promise.all([getUser(), signupOpen()]);
  // In development the button is shown even without keys, so the flow can be tried (it explains what is missing).
  const google = googleAuthConfigured() || process.env.NODE_ENV !== "production";

  if (user) {
    return (
      <AuthShell>
        <div className="rounded-2xl bg-white p-6 shadow-[0_24px_60px_-28px_rgba(6,40,30,0.35)] ring-1 ring-black/5 sm:p-8">
          <h1 className="text-[1.65rem] font-bold leading-tight tracking-[-0.025em] text-ink">You are already signed in</h1>
          <p className="mt-2 text-[0.95rem] text-muted">
            Signed in as <b className="text-ink">{user.name}</b> ({user.email}) in <b className="text-ink">{user.orgName}</b>.
          </p>
          <Link href="/app" className="btn btn-lg mt-6 h-auto min-h-12 w-full whitespace-normal py-2.5">Go to my dashboard <ArrowRight size={17} /></Link>
          <form action={logout} className="mt-3">
            <input type="hidden" name="to" value={initial} />
            <button type="submit" className="btn btn-lg btn-ghost h-auto min-h-12 w-full whitespace-normal py-2.5 text-center">
              <LogOut size={17} /> {initial === "signup" ? "Sign out and create a new account" : "Sign out and use another account"}
            </button>
          </form>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthCard initial={initial} signupOpen={open} google={google} next={next} industry={industry} industries={[...INDUSTRY_IDS]} error={error} />
    </AuthShell>
  );
}
