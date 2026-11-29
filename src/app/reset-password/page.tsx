import type { Metadata } from "next";
import { AuthShell } from "../login/AuthShell";
import { ResetForm } from "./Form";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell title="Choose a new password" intro="All your other signed-in devices will be signed out.">
      <ResetForm token={String(token ?? "").slice(0, 100)} />
    </AuthShell>
  );
}
