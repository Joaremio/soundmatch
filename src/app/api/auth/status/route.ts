import { NextResponse } from "next/server";
import { getValidSpotifyAccessToken, getValidYouTubeAccessToken } from "@/lib/oauth-session";

export async function GET() {
  const [spotifyToken, youtubeToken] = await Promise.all([
    getValidSpotifyAccessToken().catch(() => null),
    getValidYouTubeAccessToken().catch(() => null),
  ]);

  return NextResponse.json({
    spotifyConnected: Boolean(spotifyToken),
    youtubeConnected: Boolean(youtubeToken),
    spotifyConfigured: Boolean(process.env.SPOTIFY_CLIENT_ID?.trim()),
    youtubeConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    ),
  });
}
