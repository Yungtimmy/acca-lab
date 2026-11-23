import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getDb } from "@/db";
import { slipLegs, slips } from "@/db/schema";

type LegPatch = { id: string; result: "pending" | "won" | "lost" | "void" };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { status?: string; legs?: LegPatch[] } | null;
  const status = body?.status;
  if (status !== "won" && status !== "lost" && status !== "void" && status !== "pending") {
    return NextResponse.json({ error: "Result must be won, lost, void, or pending." }, { status: 400 });
  }
  if (status === "lost" && body?.legs && !body.legs.some((leg) => leg.result === "lost")) {
    return NextResponse.json({ error: "A lost slip needs at least one leg that missed." }, { status: 400 });
  }

  const db = getDb();
  if (!db) return NextResponse.json({ persisted: false });
  try {
    const [existing] = await db.select().from(slips).where(eq(slips.id, id));
    if (!existing) return NextResponse.json({ persisted: false });
    await db.update(slips).set({
      status,
      settledAt: status === "pending" ? null : new Date(),
    }).where(eq(slips.id, id));
    if (body?.legs?.length) {
      for (const leg of body.legs) {
        await db.update(slipLegs).set({ result: leg.result }).where(eq(slipLegs.id, leg.id));
      }
    } else if (status === "won" || status === "void") {
      await db.update(slipLegs).set({ result: status === "won" ? "won" : "void" }).where(eq(slipLegs.slipId, id));
    }
    return NextResponse.json({ persisted: true });
  } catch (error) {
    console.error("settle slip failed", error);
    return NextResponse.json({ persisted: false });
  }
}
