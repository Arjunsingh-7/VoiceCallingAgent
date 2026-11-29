import type { Metadata } from "next";
import { AuthPage } from "./AuthPage";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <AuthPage initial="login" next={next} error={error} />;
}
