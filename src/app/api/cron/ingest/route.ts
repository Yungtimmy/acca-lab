import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/auth";
import { runIngest } from "@/lib/data/ingest";
import { settleBuildResults } from "@/lib/sportybet/results";

async function handle(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Cron secret required." }, { status: 401 });
  }
  const result = await runIngest("cron");
  if (!result.ok) console.error("odds pull failed", result.message);
  let settled = { requests: 0, settled: 0 };
  try {
    settled = await settleBuildResults();
  } catch (error) {
    console.error("build settlement failed", error instanceof Error ? error.message : "unknown");
  }
  return NextResponse.json({ ...result, buildSettlement: settled }, { status: result.ok ? 200 : 502 });
}

export const GET = handle;
export const POST = handle;
