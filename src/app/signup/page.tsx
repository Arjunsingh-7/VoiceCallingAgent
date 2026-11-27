import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/guard";
import { AuthShell } from "../login/AuthShell";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const s = await getSession();
  if (s) redirect(s.state === "full" ? "/app" : "/setup-mfa");

  const [userCount, settings] = await Promise.all([
    prisma.user.count(),
    prisma.settings.findUnique({ where: { id: 1 }, select: { allowSignup: true } }),
  ]);
  const isFirstUser = userCount === 0;
  const open = isFirstUser || (settings?.allowSignup ?? true);

  return (
    <AuthShell>
      <div className="mt-6 grid grid-cols-2 rounded-2xl bg-blue-50/80 p-1 text-center text-sm font-bold ring-1 ring-blue-100">
        <Link href="/login" className="rounded-xl py-2 text-muted transition-colors hover:text-ink">Sign in</Link>
        <span className="rounded-xl bg-white py-2 text-primary shadow-sm">Create account</span>
      </div>
      <h1 className="mt-6 text-[1.5rem] font-extrabold leading-tight tracking-[-0.02em]">
        {isFirstUser ? "Set up your workspace" : "Create your account"}
      </h1>
      <p className="mt-1 text-sm text-muted">
        {isFirstUser ? "Create the first Super Admin account to launch your AI CRM." : "Start managing AI calls, knowledge, and leads."}
      </p>
      {open ? (
        <SignupForm isFirstUser={isFirstUser} />
      ) : (
        <div className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          Public sign-up is disabled by the workspace administrator. Ask your Super Admin to invite you or sign in below.
        </div>
      )}
      <p className="mt-5 text-center text-xs text-muted">
        Already have an account? <Link href="/login" className="font-bold text-primary hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  );
}
