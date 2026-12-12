import { NextResponse } from "next/server";
import {
  clearCookie,
  getEncryptedCookie,
  OAUTH_TX_COOKIE,
  setEncryptedCookie,
  YOUTUBE_COOKIE,
  type OAuthTransaction,
  type YouTubeTokenSession,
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

  if (error || !code || !tx || tx.provider !== "youtube" || tx.state !== state) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=youtube`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() || `${baseUrl}/api/auth/youtube/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=youtube_config`);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth_error=youtube_token`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  await setEncryptedCookie<YouTubeTokenSession>(
    YOUTUBE_COOKIE,
    {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Date.now() + tokenData.expires_in * 1000,
    },
    60 * 60 * 24 * 14
  );

  return NextResponse.redirect(`${baseUrl}${returnPath}${sep}auth=youtube`);
}
