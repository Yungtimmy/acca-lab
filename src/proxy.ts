import { NextResponse, type NextRequest } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/auth";

/**
 * Route gate for Next.js 16. This file is the successor to middleware.ts:
 * it runs before every matched route. The login page and the cron ingest
 * are the only public paths. Cron still has to present CRON_SECRET.
 * Route handlers check the session again. The proxy is not the only lock.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/api/auth/login" || pathname === "/api/cron/ingest") {
    return NextResponse.next();
  }

  const signedIn = readSession(request.cookies.get(SESSION_COOKIE)?.value, process.env.APP_SESSION_SECRET);
  if (pathname === "/login") {
    return signedIn ? NextResponse.redirect(new URL("/board", request.url)) : NextResponse.next();
  }
  if (signedIn) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg)$).*)"],
};
