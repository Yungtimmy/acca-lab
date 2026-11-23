import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { passwordMatches, sessionCookieOptions, SESSION_COOKIE, signSession } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  if (!process.env.APP_PASSWORD || !process.env.APP_SESSION_SECRET || process.env.APP_SESSION_SECRET.length < 16) {
    return NextResponse.json({ error: "The password gate is not configured." }, { status: 503 });
  }
  if (!passwordMatches(body?.password ?? "", process.env.APP_PASSWORD)) {
    return NextResponse.json({ error: "That password does not match." }, { status: 401 });
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(process.env.APP_SESSION_SECRET), sessionCookieOptions());
  return NextResponse.json({ ok: true });
}
