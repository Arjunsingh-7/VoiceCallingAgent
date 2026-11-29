import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

const site = siteUrl();

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/app", "/api", "/login", "/forgot-password", "/reset-password"] }],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
