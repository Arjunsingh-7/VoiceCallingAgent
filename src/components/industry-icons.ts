import { Briefcase, Building2, Hammer, HeartPulse, Home, Megaphone, Plane, type LucideIcon } from "lucide-react";

/** One icon per industry template (cards, menus, agent lists, the demo). */
export const INDUSTRY_ICONS: Record<string, LucideIcon> = {
  general: Briefcase, real_estate: Building2, travel: Plane, healthcare: HeartPulse, household: Home, field_services: Hammer, marketing: Megaphone,
};
export const industryIcon = (id: string): LucideIcon => INDUSTRY_ICONS[id] ?? Briefcase;
