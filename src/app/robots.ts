import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

const site = siteUrl();

export default function robots(): MetadataRoute.Robots {
  const disallow = ["/app", "/api", "/login", "/setup-mfa"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: "GPTBot", allow: "/", disallow },
      { userAgent: "OAI-SearchBot", allow: "/", disallow },
      { userAgent: "PerplexityBot", allow: "/", disallow },
      { userAgent: "ClaudeBot", allow: "/", disallow },
      { userAgent: "Google-Extended", allow: "/", disallow },
    ],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
