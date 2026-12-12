import { describe, expect, it } from "vitest";
import {
  decryptJson,
  encryptJson,
  generateCodeChallenge,
  generateCodeVerifier,
} from "@/lib/oauth-session";

describe("oauth-session crypto", () => {
  const secret = "0123456789abcdef0123456789abcdef";

  it("encrypts and decrypts token payloads with AES-256-GCM", () => {
    const payload = {
      accessToken: "sp-token-123",
      refreshToken: "sp-refresh-456",
      expiresAt: 1900000000000,
    };

    const encrypted = encryptJson(payload, secret);
    expect(encrypted).not.toContain("sp-token-123");

    const decrypted = decryptJson<typeof payload>(encrypted, secret);
    expect(decrypted).toEqual(payload);
  });

  it("rejects tampered tokens and wrong secrets", () => {
    const encrypted = encryptJson({ ok: true }, secret);
    expect(decryptJson(encrypted, "wrong-secret-key-987654321")).toBeNull();

    const tampered = `${encrypted.slice(0, -3)}xxx`;
    expect(decryptJson(tampered, secret)).toBeNull();
  });

  it("generates valid PKCE code verifier and SHA-256 S256 challenge", () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(challenge).not.toBe(verifier);
  });
});
