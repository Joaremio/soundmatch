import { NextResponse } from "next/server";
import { clearCookie, YOUTUBE_COOKIE } from "@/lib/oauth-session";

export async function POST() {
  await clearCookie(YOUTUBE_COOKIE);
  return NextResponse.json({ ok: true });
}
