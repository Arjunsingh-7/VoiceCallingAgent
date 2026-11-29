import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Outgoing requests to customer-configured URLs (n8n / webhooks) must never reach this server's own network
 * (SSRF). The URL must be https, without credentials, and every address its host resolves to must be public.
 * The format is checked when the integration is saved; DNS is checked again before every delivery (a name
 * can be re-pointed after it was saved).
 */

export class UnsafeUrlError extends Error {}

/** Private, loopback, link-local, CGNAT, multicast, reserved and documentation ranges (IPv4 and IPv6). */
export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").toLowerCase();
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local / cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) || // 192.0.0.0/24 + 192.0.2.0/24 docs
      (a === 198 && (b === 18 || b === 19)) || // benchmarking
      (a === 198 && b === 51) || (a === 203 && b === 0) || // docs
      a >= 224 // multicast + reserved + broadcast
    );
  }
  if (v === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped / -compatible addresses: judge the embedded IPv4 address.
    const mapped = ip.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const first = parseInt(ip.split(":")[0] || "0", 16);
    return (
      (first & 0xfe00) === 0xfc00 || // fc00::/7 unique local
      (first & 0xffc0) === 0xfe80 || // fe80::/10 link-local
      (first & 0xff00) === 0xff00 || // multicast
      ip.startsWith("64:ff9b:") || // NAT64
      ip.startsWith("2001:db8:") // documentation
    );
  }
  return true; // not an IP at all: treat as unsafe here
}

/** Synchronous format check (no DNS): https, no credentials, no obviously internal host. Returns the URL. */
export function checkUrlFormat(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError("Enter a full URL starting with https://");
  }
  if (u.protocol !== "https:") throw new UnsafeUrlError("The URL must start with https://");
  if (u.username || u.password) throw new UnsafeUrlError("Put credentials in the secret, not in the URL.");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !isIP(host)) {
    throw new UnsafeUrlError("The URL must point to a public internet address.");
  }
  if (isIP(host) && isPrivateAddress(host)) throw new UnsafeUrlError("The URL must point to a public internet address.");
  if (u.port && !["443", "8443"].includes(u.port)) throw new UnsafeUrlError("Use the standard https port (443).");
  return u;
}

/** Format check + DNS: every resolved address must be public. Call right before sending. */
export async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  const u = checkUrlFormat(raw);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return u;
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError(`Could not resolve ${host}.`);
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) throw new UnsafeUrlError("The URL resolves to a private network address.");
  return u;
}
