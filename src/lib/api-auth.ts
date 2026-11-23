import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession, SESSION_COOKIE } from "./auth";

export async function requireApiSession(): Promise<NextResponse | null> {
  const jar = await cookies();
  const ok = readSession(jar.get(SESSION_COOKIE)?.value, process.env.APP_SESSION_SECRET);
  if (!ok) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  return null;
}
