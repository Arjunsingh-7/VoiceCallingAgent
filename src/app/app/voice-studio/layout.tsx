import { FreshDocument } from "../_components/voice-page";

/** This page opens a Vapi web call: make sure its own security policy is the one in force (see FreshDocument). */
export default function VoiceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FreshDocument />
      {children}
    </>
  );
}
