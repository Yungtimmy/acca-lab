import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { bookSelections } from "@/lib/sportybet/book";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const payload = (await request.json().catch(() => null)) as unknown;
  const result = await bookSelections(payload);
  return NextResponse.json(result.body, { status: result.status });
}
