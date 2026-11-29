import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildServiceAccountJwt, findRowIndex, parseSpreadsheetId, sheetRange } from "../src/lib/integrations/google-sheets";
import { readState, signState } from "../src/lib/integrations/oauth-state";

const SECRET = "x".repeat(40);

describe("Google Sheets helpers", () => {
  it("parses a spreadsheet id from a link or the id itself", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd";
    expect(parseSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)).toBe(id);
    expect(parseSpreadsheetId(id)).toBe(id);
    expect(parseSpreadsheetId("https://example.com/whatever")).toBeNull();
    expect(parseSpreadsheetId("short")).toBeNull();
  });

  it("quotes worksheet names in A1 ranges", () => {
    expect(sheetRange("Leads", "A:A")).toBe("'Leads'!A:A");
    expect(sheetRange("Raj's leads", "1:1")).toBe("'Raj''s leads'!1:1");
  });

  it("builds a valid RS256 service-account assertion", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = buildServiceAccountJwt("bot@project.iam.gserviceaccount.com", pem, undefined, 1_700_000_000);
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims).toMatchObject({ iss: "bot@project.iam.gserviceaccount.com", aud: "https://oauth2.googleapis.com/token", iat: 1_700_000_000, exp: 1_700_003_600 });
    expect(claims.scope).toBe("https://www.googleapis.com/auth/spreadsheets");
    const v = createVerify("RSA-SHA256");
    v.update(`${h}.${c}`);
    expect(v.verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });

  it("finds the row of a Call ID (row 1 is the header, never matched)", () => {
    const colA = [["Call ID"], ["11"], ["12"], [""], ["13"]];
    expect(findRowIndex(colA, "12")).toBe(2);
    expect(findRowIndex(colA, "13")).toBe(4);
    expect(findRowIndex(colA, "Call ID")).toBe(-1);
    expect(findRowIndex(colA, "99")).toBe(-1);
    expect(findRowIndex(undefined, "1")).toBe(-1);
  });
});

describe("OAuth state", () => {
  const s = { o: 5, u: 9, i: null, n: "nonce-abc", exp: Date.now() + 60_000 };
  it("round-trips only with the right signature, nonce and before expiry", () => {
    const token = signState(s, SECRET);
    expect(readState(token, "nonce-abc", Date.now(), SECRET)).toMatchObject({ o: 5, u: 9 });
    expect(readState(token, "other-nonce", Date.now(), SECRET)).toBeNull();
    expect(readState(token, "nonce-abc", Date.now() + 120_000, SECRET)).toBeNull();
    expect(readState(token, "nonce-abc", Date.now(), "y".repeat(40))).toBeNull();
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...s, o: 6 })).toString("base64url");
    expect(readState(`${forged}.${sig}`, "nonce-abc", Date.now(), SECRET)).toBeNull();
    expect(readState(`${payload}.`, "nonce-abc", Date.now(), SECRET)).toBeNull();
    expect(readState(null, "nonce-abc", Date.now(), SECRET)).toBeNull();
  });
});
