import type { Metadata } from "next";
import { AuthPage } from "../login/AuthPage";

export const metadata: Metadata = { title: "Create your account", description: "Create a MultiVoice workspace and launch an AI voice agent for your business.", robots: { index: false, follow: true } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ industry?: string; error?: string }> }) {
  const { industry, error } = await searchParams;
  return <AuthPage initial="signup" industry={industry} error={error} />;
}
