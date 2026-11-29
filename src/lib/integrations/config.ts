import "server-only";
import { decrypt, encrypt } from "../crypto";

/** Secret part of an integration, stored AES-GCM encrypted in Integration.configEnc. Never sent to browsers. */
export type WebhookConfig = { kind: "webhook"; url: string; secret: string };
export type SheetsConfig = {
  kind: "google_sheets";
  auth: "service_account" | "oauth";
  spreadsheetId: string;
  worksheet: string;
  /** OAuth only: the Google refresh token and the account it belongs to. */
  refreshToken?: string | null;
  googleEmail?: string | null;
};
export type IntegrationConfig = WebhookConfig | SheetsConfig;

export const sealConfig = (c: IntegrationConfig) => encrypt(JSON.stringify(c));

export function openConfig(blob: string | null | undefined): IntegrationConfig | null {
  const plain = decrypt(blob);
  if (!plain) return null;
  try {
    const c = JSON.parse(plain) as IntegrationConfig;
    return c && (c.kind === "webhook" || c.kind === "google_sheets") ? c : null;
  } catch {
    return null;
  }
}
