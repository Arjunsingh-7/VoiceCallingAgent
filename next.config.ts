import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/** Content Security Policy. The browser test-call page also needs Vapi + Daily (the WebRTC layer Vapi uses). */
function csp(voice: boolean) {
  return [
    "default-src 'self'",
    // Next.js needs inline bootstrap scripts; dev mode also needs eval for hot reload.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${voice ? " 'wasm-unsafe-eval' https://c.daily.co https://*.daily.co" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' https: blob:", // call recordings stored by Vapi
    `connect-src 'self'${dev ? " ws:" : ""}${voice ? " https://api.vapi.ai wss://api.vapi.ai https://*.daily.co wss://*.daily.co" : ""}`,
    `worker-src 'self' blob:${voice ? " https://*.daily.co" : ""}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const common = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "Origin-Agent-Cluster", value: "?1" },
];

// Private pages and API answers are never stored by browsers or shared caches.
const noStore = [{ key: "Cache-Control", value: "private, no-store, max-age=0" }];

const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // No source maps in the browser: the app's code and logic are not published.
  productionBrowserSourceMaps: false,
  compress: true,
  experimental: { serverActions: { bodySizeLimit: "5mb" }, optimizePackageImports: ["lucide-react"] },
  async headers() {
    return [
      // Later entries override earlier ones for the same header.
      { source: "/:path*", headers: [...common, { key: "Content-Security-Policy", value: csp(false) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" }] },
      // Public homepage hosts the live interactive Voice Orb demo widget.
      { source: "/", headers: [{ key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      // Authenticated portal uses client-side navigation to /app/test-call, so allow voice CSP & mic across /app.
      { source: "/app", headers: [...noindex, ...noStore, { key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      { source: "/app/:path*", headers: [...noindex, ...noStore, { key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      { source: "/login/:path*", headers: noindex },
      { source: "/login", headers: noindex },
      { source: "/setup-mfa", headers: noindex },
      { source: "/api/:path*", headers: [...noindex, ...noStore] },
    ];
  },
};

export default nextConfig;
