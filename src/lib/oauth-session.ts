import crypto from "node:crypto";
import { cookies } from "next/headers";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

export const SPOTIFY_COOKIE = "sm_spotify_session";
export const YOUTUBE_COOKIE = "sm_youtube_session";
export const OAUTH_TX_COOKIE = "sm_oauth_tx";

export interface SpotifyTokenSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export interface YouTubeTokenSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export interface OAuthTransaction {
  provider: "spotify" | "youtube";
  state: string;
  codeVerifier?: string;
  returnTo: string;
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret).digest();
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET não configurado em produção.");
  }
  return "soundmatch-local-dev-secret-change-me";
}

export function encryptJson<T>(payload: T, secret = getSessionSecret()): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(json), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptJson<T>(token: string, secret = getSessionSecret()): T | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < IV_BYTES + 16 + 1) return null;
    const iv = raw.subarray(0, IV_BYTES);
    const tag = raw.subarray(IV_BYTES, IV_BYTES + 16);
    const ciphertext = raw.subarray(IV_BYTES + 16);
    const key = deriveKey(secret);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function generateState(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function generateCodeVerifier(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function generateCodeChallenge(verifier: string): string {
  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function setEncryptedCookie<T>(name: string, value: T, maxAgeSeconds: number): Promise<void> {
  const store = await cookies();
  store.set(name, encryptJson(value), cookieOptions(maxAgeSeconds));
}

export async function getEncryptedCookie<T>(name: string): Promise<T | null> {
  const store = await cookies();
  const raw = store.get(name)?.value;
  if (!raw) return null;
  return decryptJson<T>(raw);
}

export async function clearCookie(name: string): Promise<void> {
  const store = await cookies();
  store.delete(name);
}

/**
 * Returns a valid Spotify user access token, refreshing it automatically when expired.
 */
export async function getValidSpotifyAccessToken(): Promise<string | null> {
  const session = await getEncryptedCookie<SpotifyTokenSession>(SPOTIFY_COOKIE);
  if (!session) return null;

  if (Date.now() < session.expiresAt - 30_000) {
    return session.accessToken;
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!session.refreshToken || !clientId) {
    return null;
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
    client_id: clientId,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (clientSecret) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  }

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers,
    body,
    cache: "no-store",
  });

  if (!res.ok) return null;
  const refreshed = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  await setEncryptedCookie<SpotifyTokenSession>(
    SPOTIFY_COOKIE,
    {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token ?? session.refreshToken,
      expiresAt: Date.now() + refreshed.expires_in * 1000,
    },
    60 * 60 * 24 * 14
  );

  return refreshed.access_token;
}

/**
 * Returns a valid Google/YouTube user access token, refreshing when possible.
 */
export async function getValidYouTubeAccessToken(): Promise<string | null> {
  const session = await getEncryptedCookie<YouTubeTokenSession>(YOUTUBE_COOKIE);
  if (!session) return null;

  if (Date.now() < session.expiresAt - 30_000) {
    return session.accessToken;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!session.refreshToken || !clientId || !clientSecret) {
    return null;
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });

  if (!res.ok) return null;
  const refreshed = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };

  await setEncryptedCookie<YouTubeTokenSession>(
    YOUTUBE_COOKIE,
    {
      accessToken: refreshed.access_token,
      refreshToken: session.refreshToken,
      expiresAt: Date.now() + refreshed.expires_in * 1000,
    },
    60 * 60 * 24 * 14
  );

  return refreshed.access_token;
}
