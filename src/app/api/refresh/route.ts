import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { runIngest } from "@/lib/data/ingest";

export async function POST() {
  const denied = await requireApiSession();
  if (denied) return denied;
  const result = await runIngest("manual");
  if (!result.ok) console.error("odds pull failed", result.message);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
