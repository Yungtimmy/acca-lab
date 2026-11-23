import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getDb } from "@/db";
import { fixtures, oddsSnapshots } from "@/db/schema";

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    fixtureId?: string;
    market?: string;
    selection?: string;
    bookmaker?: string;
    odds?: string;
  } | null;
  if (!body?.fixtureId || !body.market || !body.selection || !body.bookmaker || !body.odds || !/^\d+(\.\d+)?$/.test(body.odds)) {
    return NextResponse.json({ error: "A fixture, market, selection, book, and decimal odds are required." }, { status: 400 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ persisted: false });
  try {
    const [fixture] = await db.select().from(fixtures).where(eq(fixtures.id, body.fixtureId));
    if (!fixture) return NextResponse.json({ persisted: false });
    const id = `bookie:${body.fixtureId}:${body.market}:${body.selection}:${body.bookmaker}`;
    const values = {
      fixtureId: body.fixtureId,
      market: body.market,
      selection: body.selection,
      bookmaker: body.bookmaker,
      decimalOdds: body.odds,
      sharpP: null,
      sharpLabel: "Bookie price",
      modelP: null,
      modelName: "bookie",
      manualOverride: false,
      example: false,
      capturedAt: new Date(),
    };
    await db.insert(oddsSnapshots).values({ id, ...values }).onConflictDoUpdate({ target: oddsSnapshots.id, set: values });
    return NextResponse.json({ persisted: true });
  } catch (error) {
    console.error("price save failed", error);
    return NextResponse.json({ persisted: false });
  }
}
