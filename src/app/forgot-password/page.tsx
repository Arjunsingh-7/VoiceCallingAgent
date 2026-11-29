import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "../login/AuthShell";
import { ForgotForm } from "./Form";

export const metadata: Metadata = { title: "Reset password", robots: { index: false, follow: false } };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Reset your password" intro="We will e-mail you a link to choose a new password.">
      <ForgotForm />
      <p className="mt-6 text-center text-sm text-muted"><Link href="/login" className="font-bold text-primary hover:underline">Back to sign in</Link></p>
    </AuthShell>
  );
}
