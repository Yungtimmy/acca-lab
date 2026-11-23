import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/auth";
import { runIngest } from "@/lib/data/ingest";

async function handle(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Cron secret required." }, { status: 401 });
  }
  const result = await runIngest("cron");
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

export const GET = handle;
export const POST = handle;
