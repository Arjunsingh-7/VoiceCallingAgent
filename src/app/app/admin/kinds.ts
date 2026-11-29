import type { Tone } from "../_components/ui";

/** Wallet transaction kinds as shown in the admin console. */
export const KIND: Record<string, { label: string; tone: Tone }> = {
  recharge: { label: "Recharge", tone: "green" },
  call: { label: "Call", tone: "grey" },
  adjustment: { label: "Adjustment", tone: "amber" },
  bonus: { label: "Bonus", tone: "blue" },
  refund: { label: "Refund", tone: "blue" },
};
