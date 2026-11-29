import type { LeadStatus } from "@/lib/intel/types";
import type { Tone } from "../_components/ui";

/** Badge colour per AI lead status (shared by the CRM overview and the Leads page). */
export const LEAD_TONE: Record<LeadStatus, Tone> = {
  hot: "red", warm: "amber", cold: "blue", not_interested: "grey", callback_required: "violet", qualified: "emerald", disqualified: "grey",
};
