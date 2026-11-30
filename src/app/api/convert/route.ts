import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { convertCode, isConvertTarget, normalizeCode } from "@/lib/convert/betloy";
import { decodeShareCode } from "@/lib/sportybet/decode";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const payload = (await request.json().catch(() => null)) as { code?: unknown; to?: unknown } | null;
  const code = normalizeCode(typeof payload?.code === "string" ? payload.code : "");
  if (!code) {
    return NextResponse.json(
      { ok: false, error: "That doesn't look like a SportyBet code. Codes are letters and numbers, like 58CFLYL.", legs: [] },
      { status: 400 },
    );
  }
  const to = typeof payload?.to === "string" ? payload.to.toLowerCase() : "";
  if (!isConvertTarget(to)) {
    return NextResponse.json({ ok: false, error: "Pick a book to convert to.", legs: [] }, { status: 400 });
  }

  // Read the source slip first. It is free, and a bad code should never spend a conversion.
  const decoded = await decodeShareCode(code);
  if (decoded.error) {
    return NextResponse.json({ ok: false, error: decoded.error, legs: [] }, { status: decoded.status });
  }

  const converted = await convertCode(code, to);
  const ok = Boolean(converted.code);
  return NextResponse.json(
    {
      ok,
      error: converted.error ?? null,
      legs: decoded.legs,
      code: converted.code ?? null,
      shareUrl: converted.shareUrl ?? null,
      creditsRemaining: converted.creditsRemaining ?? null,
    },
    { status: ok ? 200 : converted.status },
  );
}
