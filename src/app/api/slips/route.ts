import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getDb } from "@/db";
import { slipLegs, slips } from "@/db/schema";
import type { LogSlip } from "@/lib/data/types";
import { priceAcca } from "@/lib/math/acca";

type IncomingLeg = {
  fixtureId?: string | null;
  pick?: string;
  market?: string;
  matchLabel?: string;
  odds?: string;
  sharpP?: string | null;
  sharpLabel?: string;
  manualOverride?: boolean;
};

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { bookmaker?: string; stake?: string; legs?: IncomingLeg[] } | null;
  const bookmaker = body?.bookmaker?.trim() ?? "";
  const stake = body?.stake ?? "";
  const legs = body?.legs ?? [];
  if (!bookmaker || !/^\d+(\.\d+)?$/.test(stake) || Number(stake) <= 0 || legs.length === 0) {
    return NextResponse.json({ error: "A book, a stake, and at least one leg are required." }, { status: 400 });
  }
  if (legs.some((leg) => !leg.pick || !leg.odds || !/^\d+(\.\d+)?$/.test(leg.odds) || Number(leg.odds) <= 1)) {
    return NextResponse.json({ error: "Each leg needs a pick and decimal odds above 1." }, { status: 400 });
  }
  const fixtureIds = legs.map((leg) => leg.fixtureId).filter((id): id is string => Boolean(id));
  if (new Set(fixtureIds).size !== fixtureIds.length) {
    return NextResponse.json({ error: "Same-match legs are not saved until they are one combined market." }, { status: 400 });
  }

  const ticket = priceAcca(
    legs.map((leg, index) => ({
      id: String(index),
      fixtureId: leg.fixtureId || `manual-${index}`,
      odds: leg.odds!,
      modelP: leg.sharpP ?? null,
    })),
  );
  if (ticket.sameMatch || !ticket.combinedOdds) {
    return NextResponse.json({ error: "Same-match legs are not saved until they are one combined market." }, { status: 400 });
  }

  const id = randomUUID();
  const placedOn = new Date();
  const logSlip: LogSlip = {
    id,
    placedOn: placedOn.toISOString(),
    bookmaker,
    stake,
    odds: ticket.combinedOdds.toFixed(6),
    status: "pending",
    example: false,
    negativeEv: ticket.negativeEv,
    legs: legs.map((leg) => ({
      id: randomUUID(),
      pick: leg.pick!,
      match: leg.matchLabel || leg.pick!,
      market: leg.market || "Manual",
      odds: leg.odds!,
      result: "pending",
    })),
  };

  const db = getDb();
  if (!db) return NextResponse.json({ persisted: false, slip: logSlip });

  try {
    await db.insert(slips).values({
      id,
      bookmaker,
      stakeNgn: stake,
      combinedOdds: ticket.combinedOdds.toFixed(6),
      modelHitRate: ticket.modelHitRate?.toFixed(6) ?? null,
      expectedReturn: ticket.expectedReturn?.toFixed(6) ?? null,
      breakEvenP: ticket.breakEvenP?.toFixed(6) ?? null,
      status: "pending",
      negativeEv: ticket.negativeEv,
      placedOn,
      example: false,
    });
    await db.insert(slipLegs).values(
      logSlip.legs.map((leg, index) => ({
        id: leg.id,
        slipId: id,
        fixtureId: legs[index].fixtureId || null,
        position: index + 1,
        pick: leg.pick,
        market: leg.market,
        matchLabel: leg.match,
        sharpP: legs[index].sharpP ?? null,
        sharpLabel: legs[index].sharpLabel || "No sharp line",
        bookieOdds: leg.odds,
        manualOverride: Boolean(legs[index].manualOverride),
        result: "pending",
      })),
    );
    return NextResponse.json({ persisted: true, slip: logSlip });
  } catch (error) {
    console.error("save slip failed", error);
    return NextResponse.json({ persisted: false, slip: logSlip });
  }
}
