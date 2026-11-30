import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { convertCode, isConvertBook, normalizeCode } from "@/lib/convert/betrelay";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const payload = (await request.json().catch(() => null)) as { code?: unknown; to?: unknown } | null;
  const code = normalizeCode(typeof payload?.code === "string" ? payload.code : "");
  if (!code) {
    return NextResponse.json(
      { ok: false, error: "That doesn't look like a SportyBet code. Codes are letters and numbers, like 58CFLYL." },
      { status: 400 },
    );
  }
  const to = typeof payload?.to === "string" ? payload.to.toLowerCase() : "";
  if (!isConvertBook(to)) {
    return NextResponse.json({ ok: false, error: "Pick a book to convert to." }, { status: 400 });
  }
  const result = await convertCode(code, to);
  return NextResponse.json(result.body, { status: result.status });
}
