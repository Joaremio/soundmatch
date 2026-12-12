import { NextResponse } from "next/server";
import { clearCookie, SPOTIFY_COOKIE } from "@/lib/oauth-session";

export async function POST() {
  await clearCookie(SPOTIFY_COOKIE);
  return NextResponse.json({ ok: true });
}
