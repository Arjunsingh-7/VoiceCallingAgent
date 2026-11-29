"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SignupForm } from "../signup/SignupForm";
import { LoginForm } from "./LoginForm";
import s from "./auth.module.css";

type Side = "login" | "signup";

const GOOGLE_ERRORS: Record<string, string> = {
  google_off: "Google sign-in is not set up on this server yet (add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, see docs/API-KEYS.md). Use email and password for now.",
  google_cancelled: "Google sign-in was cancelled.",
  google_expired: "The Google sign-in took too long or was opened in another browser. Please try again.",
  google_failed: "Google sign-in did not work. Please try again.",
  google_inactive: "This account is disabled. Ask your workspace owner.",
  google_no_account: "There is no account for this Google email, and new sign-ups are closed on this server.",
  google_busy: "Too many attempts from this network. Please try again later.",
};

function GoogleButton({ intent, next, industry }: { intent: Side; next?: string; industry?: string }) {
  const q = new URLSearchParams({ intent });
  if (next) q.set("next", next);
  if (industry) q.set("industry", industry);
  return (
    // A plain link (full-page navigation): the server redirects to Google's account chooser.
    <a href={`/api/auth/google?${q}`} className="flex h-12 w-full items-center justify-center gap-3 rounded-lg border border-[#dadce0] bg-white text-[0.95rem] font-semibold text-[#1f1f1f] transition hover:bg-[#f8f9fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      <svg aria-hidden width="20" height="20" viewBox="0 0 48 48">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      {intent === "signup" ? "Sign up with Google" : "Continue with Google"}
    </a>
  );
}

function Divider() {
  return (
    <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted">
      <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/**
 * One card, two faces: "Sign in" on the front, "Create account" on the back. Switching turns the card
 * (no page load) and updates the address bar. After a successful sign-up it turns to "Sign in" with the
 * email filled in — the new owner signs in with the password they just chose.
 */
export function AuthCard(props: {
  initial: Side;
  signupOpen: boolean;
  google: boolean;
  next?: string;
  industry?: string;
  industries: string[];
  error?: string;
}) {
  const [side, setSide] = useState<Side>(props.signupOpen ? props.initial : "login");
  const [created, setCreated] = useState<{ email: string; message: string } | null>(null);
  const loginRef = useRef<HTMLDivElement>(null);
  const signupRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      const url = side === "login" ? `/login${props.next ? `?next=${encodeURIComponent(props.next)}` : ""}` : "/signup";
      window.history.replaceState(null, "", url);
      document.title = side === "login" ? "Sign in · MultiVoice" : "Create your account · MultiVoice";
    } catch {
      /* ignore */
    }
    // Move focus into the face that is now visible (after the turn starts).
    const t = window.setTimeout(() => (side === "login" ? loginRef : signupRef).current?.querySelector<HTMLElement>("input:not([type=hidden])")?.focus(), 350);
    return () => window.clearTimeout(t);
  }, [side, props.next]);

  const onCreated = useCallback((email: string, message: string) => {
    setCreated({ email, message });
    setSide("login");
  }, []);

  const googleError = props.error ? GOOGLE_ERRORS[props.error] : undefined;
  const face = "rounded-2xl bg-white p-6 shadow-[0_24px_60px_-28px_rgba(6,40,30,0.35)] ring-1 ring-black/5 sm:p-8";

  return (
    <div className={s.scene}>
      <div className={s.card} data-side={side}>
        {/* Front: sign in */}
        <div ref={loginRef} className={`${s.face} ${face}`} inert={side !== "login"} aria-hidden={side !== "login"}>
          <h1 className="text-[1.65rem] font-bold leading-tight tracking-[-0.025em] text-ink">{created ? "Welcome aboard" : "Welcome back"}</h1>
          <p className="mt-1.5 text-[0.95rem] text-muted">Sign in to your workspace.</p>
          {googleError && side === "login" && <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-800 ring-1 ring-amber-600/20">{googleError}</p>}
          {props.google && (
            <>
              <div className="mt-6"><GoogleButton intent="login" next={props.next} /></div>
              <Divider />
            </>
          )}
          <div className={props.google ? "" : "mt-6"}>
            <LoginForm next={props.next} email={created?.email} notice={created?.message} />
          </div>
          {props.signupOpen && (
            <p className="mt-6 text-center text-sm text-muted">
              New to MultiVoice?{" "}
              <button type="button" onClick={() => setSide("signup")} className="font-bold text-primary hover:underline">Create a free account</button>
            </p>
          )}
        </div>

        {/* Back: create account */}
        {props.signupOpen && (
          <div ref={signupRef} className={`${s.face} ${s.back} ${face}`} inert={side !== "signup"} aria-hidden={side !== "signup"}>
            <h1 className="text-[1.65rem] font-bold leading-tight tracking-[-0.025em] text-ink">Create your workspace</h1>
            <p className="mt-1.5 text-[0.95rem] text-muted">Free to sign up · no card, no API keys. Pay per minute from a prepaid wallet. Your workspace starts empty and private to your team.</p>
            {googleError && side === "signup" && <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-800 ring-1 ring-amber-600/20">{googleError}</p>}
            {props.google && (
              <>
                <div className="mt-6"><GoogleButton intent="signup" industry={props.industry} /></div>
                <Divider />
              </>
            )}
            <div className={props.google ? "" : "mt-6"}>
              <SignupForm industries={props.industries} initial={props.industry} onCreated={onCreated} />
            </div>
            <p className="mt-6 text-center text-sm text-muted">
              Already have an account?{" "}
              <button type="button" onClick={() => setSide("login")} className="font-bold text-primary hover:underline">Sign in</button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
