import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/** Content Security Policy. The browser test-call page also needs Vapi + Daily (the WebRTC layer Vapi uses). */
function csp(voice: boolean) {
  return [
    "default-src 'self'",
    // Next.js needs inline bootstrap scripts; dev mode also needs eval for hot reload.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${voice ? " https://c.daily.co https://*.daily.co" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' https: blob:", // call recordings stored by Vapi
    `connect-src 'self'${dev ? " ws:" : ""}${voice ? " https://api.vapi.ai wss://api.vapi.ai https://*.daily.co wss://*.daily.co" : ""}`,
    `worker-src 'self' blob:`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * The billing page only: Razorpay Checkout (script + its payment frame) and the redirect to Stripe Checkout.
 * Everything else stays as strict as csp(false).
 */
function cspBilling() {
  return csp(false)
    .replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com")
    .replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https://cdn.razorpay.com")
    .replace("connect-src 'self'", "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com")
    .replace("frame-src 'none'", "frame-src https://api.razorpay.com https://checkout.razorpay.com")
    .replace("form-action 'self'", "form-action 'self' https://checkout.stripe.com https://billing.stripe.com");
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
  // A second build folder lets a dev server run next to a production one (local testing only).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // No source maps in the browser: the app's code and logic are not published.
  productionBrowserSourceMaps: false,
  compress: true,
  experimental: { serverActions: { bodySizeLimit: "5mb" }, optimizePackageImports: ["lucide-react"] },
  async headers() {
    return [
      // Later entries override earlier ones for the same header.
      { source: "/:path*", headers: [...common, { key: "Content-Security-Policy", value: csp(false) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" }] },
      { source: "/app/test-call", headers: [{ key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      // Voice Studio plays real samples through a short Vapi web call (Daily + microphone permission).
      { source: "/app/voice-studio", headers: [{ key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      // Billing: Razorpay Checkout opens payment pop-ups (netbanking / 3-D Secure), so allow pop-ups to talk back.
      { source: "/app/billing", headers: [{ key: "Content-Security-Policy", value: cspBilling() }, { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }] },
      // Landing page bot widget: browser speech recognition needs the microphone (no Vapi call here, so the CSP stays strict).
      { source: "/", headers: [{ key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      // The public "Talk to the bot" demo: microphone (browser speech + Vapi voice call) on this page only.
      { source: "/demo", headers: [{ key: "Content-Security-Policy", value: csp(true) }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }] },
      // The public landing page is indexed; the portal, sign-in and API never are.
      { source: "/app/:path*", headers: [...noindex, ...noStore] },
      { source: "/app", headers: [...noindex, ...noStore] },
      { source: "/login/:path*", headers: noindex },
      { source: "/login", headers: noindex },
      { source: "/setup-mfa", headers: noindex },
      { source: "/api/:path*", headers: [...noindex, ...noStore] },
    ];
  },
};

export default nextConfig;
