import { FreshDocument } from "@/app/app/_components/voice-page";

/** The demo opens a Vapi web call: make sure its own security policy is the one in force (see FreshDocument). */
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FreshDocument />
      {children}
    </>
  );
}
