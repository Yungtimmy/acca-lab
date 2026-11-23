import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { runIngest } from "@/lib/data/ingest";

export async function POST() {
  const denied = await requireApiSession();
  if (denied) return denied;
  const result = await runIngest("manual");
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
