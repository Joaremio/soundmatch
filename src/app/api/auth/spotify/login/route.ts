import { NextResponse } from "next/server";
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
  OAUTH_TX_COOKIE,
  setEncryptedCookie,
  type OAuthTransaction,
} from "@/lib/oauth-session";

function sanitizeReturnTo(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export async function GET(req: Request) {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const redirectUri =
    process.env.SPOTIFY_REDIRECT_URI?.trim() ||
    `${process.env.APP_URL?.trim() || "http://127.0.0.1:3000"}/api/auth/spotify/callback`;

  if (!clientId) {
    return NextResponse.json(
      { error: "SPOTIFY_CLIENT_ID não configurado no servidor." },
      { status: 500 }
    );
  }

  const url = new URL(req.url);
  const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));

  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);

  await setEncryptedCookie<OAuthTransaction>(
    OAUTH_TX_COOKIE,
    {
      provider: "spotify",
      state,
      codeVerifier,
      returnTo,
    },
    60 * 10
  );

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: codeChallenge,
    state,
    scope: "playlist-modify-public playlist-modify-private",
  });

  return NextResponse.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
}
