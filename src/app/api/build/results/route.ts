import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { readBuildResults } from "@/lib/sportybet/results";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireApiSession();
  if (denied) return denied;
  return NextResponse.json(await readBuildResults());
}
