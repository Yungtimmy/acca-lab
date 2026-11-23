import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { exampleMode } from "@/lib/data/load";
import { fetchAdditionalMarkets } from "@/lib/data/ingest";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const { id } = await context.params;
  if (exampleMode()) {
    return NextResponse.json({
      ok: true,
      example: true,
      message: "Example data has no live extra markets to fetch.",
      legs: [],
    });
  }
  const result = await fetchAdditionalMarkets(id);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
