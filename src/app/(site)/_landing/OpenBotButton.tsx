"use client";

import { MessageCircle } from "lucide-react";

export const OPEN_BOT_EVENT = "mv:open-bot";

/** Opens the floating chat bot (BotWidget listens for this event). Falls back to /demo without JavaScript. */
export function OpenBotButton({ className, children, industry }: { className?: string; children?: React.ReactNode; industry?: string }) {
  return (
    <a
      href="/demo"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(OPEN_BOT_EVENT, { detail: { industry } }));
      }}
    >
      {children ?? (<><MessageCircle size={18} /> Talk to the bot</>)}
    </a>
  );
}
