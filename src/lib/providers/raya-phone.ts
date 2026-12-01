/**
 * Pure phone formatting and external id helpers for Raya Voice AI (v1.getraya.app).
 * Raya's POST /api/call expects `to_number` (local digits) and `country_code` (e.g. "91").
 */

export function splitRayaPhone(phone: string, defaultCountryCode = "91"): { countryCode: string; toNumber: string } {
  const clean = phone.trim().replace(/[^\d+]/g, "");
  const fallbackCc = defaultCountryCode.replace(/\D/g, "") || "91";
  const digits = clean.replace(/\D/g, "");

  if (clean.startsWith("+")) {
    // India (+91XXXXXXXXXX)
    if (digits.startsWith("91") && digits.length === 12) return { countryCode: "91", toNumber: digits.slice(2) };
    // US/Canada (+1XXXXXXXXXX)
    if (digits.startsWith("1") && digits.length === 11) return { countryCode: "1", toNumber: digits.slice(1) };
    // Configured default country code prefix (e.g. +44 / +971)
    if (digits.startsWith(fallbackCc) && digits.length > fallbackCc.length + 6) {
      return { countryCode: fallbackCc, toNumber: digits.slice(fallbackCc.length) };
    }
  }
  // 10-digit Indian local number or 0-prefixed local number
  if (digits.length === 11 && digits.startsWith("0")) return { countryCode: fallbackCc, toNumber: digits.slice(1) };
  if (digits.length === 10) return { countryCode: fallbackCc, toNumber: digits };
  return { countryCode: fallbackCc, toNumber: digits };
}

export const rayaExternalId = (orgId: number, callId: string | number) => `raya:${orgId}:${callId}`;
