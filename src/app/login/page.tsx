import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/guard";
import { AuthShell } from "./AuthShell";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const s = await getSession();
  if (s) redirect(s.state === "full" ? "/app" : "/setup-mfa");
  const { next } = await searchParams;
  return (
    <AuthShell>
      <div className="mt-6 grid grid-cols-2 rounded-2xl bg-blue-50/80 p-1 text-center text-sm font-bold ring-1 ring-blue-100">
        <span className="rounded-xl bg-white py-2 text-primary shadow-sm">Sign in</span>
        <Link href="/signup" className="rounded-xl py-2 text-muted transition-colors hover:text-ink">Create account</Link>
      </div>
      <h1 className="mt-6 text-[1.5rem] font-extrabold leading-tight tracking-[-0.02em]">Welcome back</h1>
      <p className="mt-1 text-sm text-muted">Sign in to your AI calling &amp; CRM workspace.</p>
      <LoginForm next={next} />
      <p className="mt-5 text-center text-xs text-muted">
        New here? <Link href="/signup" className="font-bold text-primary hover:underline">Create an account</Link>
      </p>
    </AuthShell>
  );
}
