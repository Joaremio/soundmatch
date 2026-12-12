import { NextResponse } from "next/server";
import {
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
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${process.env.APP_URL?.trim() || "http://127.0.0.1:3000"}/api/auth/youtube/callback`;

  if (!clientId) {
    return NextResponse.json(
      { error: "GOOGLE_CLIENT_ID não configurado no servidor." },
      { status: 500 }
    );
  }

  const url = new URL(req.url);
  const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));
  const state = generateState();

  await setEncryptedCookie<OAuthTransaction>(
    OAUTH_TX_COOKIE,
    {
      provider: "youtube",
      state,
      returnTo,
    },
    60 * 10
  );

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/youtube",
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}
