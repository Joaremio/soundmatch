import { NextResponse } from "next/server";
import {
  clearCookie,
  getEncryptedCookie,
  OAUTH_TX_COOKIE,
  setEncryptedCookie,
  SPOTIFY_COOKIE,
  type OAuthTransaction,
  type SpotifyTokenSession,
} from "@/lib/oauth-session";

export async function GET(req: Request) {
  const reqUrl = new URL(req.url);
  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  const error = reqUrl.searchParams.get("error");
  const baseUrl = process.env.APP_URL?.trim() || reqUrl.origin;

  const tx = await getEncryptedCookie<OAuthTransaction>(OAUTH_TX_COOKIE);
  await clearCookie(OAUTH_TX_COOKIE);

  const returnPath = tx?.returnTo || "/";
  const sep = returnPath.includes("?") ? "&" : "?";

  if (error || !code || !tx || tx.provider !== "spotify" || tx.state !== state || !tx.codeVerifier) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=spotify`);
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.SPOTIFY_REDIRECT_URI?.trim() || `${baseUrl}/api/auth/spotify/callback`;

  if (!clientId) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=spotify_config`);
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: tx.codeVerifier,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (clientSecret) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  }

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers,
    body,
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=spotify_token`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  await setEncryptedCookie<SpotifyTokenSession>(
    SPOTIFY_COOKIE,
    {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Date.now() + tokenData.expires_in * 1000,
    },
    60 * 60 * 24 * 14
  );

  return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth=spotify`);
}
