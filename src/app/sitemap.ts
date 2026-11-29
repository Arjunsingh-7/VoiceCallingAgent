import type { MetadataRoute } from "next";
import { PAGES } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { SOLUTIONS } from "@/lib/solutions";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = siteUrl();
  const updated = new Date("2026-11-29");
  return [
    ...Object.values(PAGES).map((p) => ({ url: `${site}${p.path === "/" ? "/" : p.path}`, changeFrequency: "monthly" as const, priority: p.priority, lastModified: updated })),
    { url: `${site}/solutions`, changeFrequency: "monthly" as const, priority: 0.9, lastModified: updated },
    ...SOLUTIONS.map((s) => ({ url: `${site}/solutions/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.85, lastModified: updated })),
    { url: `${site}/signup`, changeFrequency: "yearly" as const, priority: 0.5, lastModified: updated },
  ];
}
