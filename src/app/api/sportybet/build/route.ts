import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { loadBoard } from "@/lib/data/load";
import type { BoardLeg } from "@/lib/data/types";
import { fetchLeagueEvents } from "@/lib/sportybet/catalog";
import { DC_LABEL, shareIds, type DcSide } from "@/lib/sportybet/ids";
import { dcSideFromPick, logUnmatched, matchFixtures, pickLabel, type SharpFixture } from "@/lib/sportybet/match";
import { MAX_LEGS_CAP, optimizeSlip } from "@/lib/sportybet/optimize";
import { slipText } from "@/lib/sportybet/share";
import { sportyTournamentId } from "@/lib/sportybet/tournaments";

export const dynamic = "force-dynamic";

const MARKETS = new Set(["double_chance", "h2h", "totals"]);

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    market?: string;
    targetOdds?: string;
    maxLegs?: number | null;
  } | null;
  const market = body?.market || "double_chance";
  if (!MARKETS.has(market)) return NextResponse.json({ ok: false, error: "Unknown market." }, { status: 400 });
  if (market !== "double_chance") {
    return NextResponse.json({ ok: false, error: "Only Double Chance is wired so far." }, { status: 400 });
  }
  const targetOdds = body?.targetOdds ?? "";
  if (!/^\d+(\.\d+)?$/.test(targetOdds) || Number(targetOdds) <= 1) {
    return NextResponse.json({ ok: false, error: "Set a target above 1." }, { status: 400 });
  }
  if (body?.maxLegs !== null && body?.maxLegs !== undefined) {
    if (typeof body.maxLegs !== "number" || !Number.isInteger(body.maxLegs) || body.maxLegs < 1 || body.maxLegs > MAX_LEGS_CAP) {
      return NextResponse.json({ ok: false, error: "Max legs should be a whole number from 1 to 15." }, { status: 400 });
    }
  }

  const board = await loadBoard();
  const fixtures = sharpFixtures(board.legs);
  if (fixtures.length === 0) {
    return NextResponse.json({
      ok: false,
      error: "No sharp Double Chance lines to build from.",
      example: board.example,
      legs: [],
      slip: "",
    });
  }

  const tournamentIds = [...new Set(fixtures.map((fixture) => sportyTournamentId(fixture.leagueId)).filter((id): id is string => Boolean(id)))];
  const pulled = await fetchLeagueEvents(tournamentIds);
  if (pulled.events.length === 0) {
    const blocked = pulled.blocked;
    return NextResponse.json({
      ok: false,
      blocked,
      error: blocked
        ? "SportyBet blocked this network (403). A Vercel function is a datacentre address too, so the copy-slip list is the fallback once prices load."
        : "SportyBet didn't return prices.",
      example: board.example,
      legs: [],
      slip: "",
    });
  }

  const { matches, unmatched } = matchFixtures(fixtures, pulled.events);
  logUnmatched(unmatched);
  const optimized = optimizeSlip(
    matches.map((match) => ({
      matchId: match.fixtureId,
      outcomes: match.outcomes.map((outcome) => ({ side: outcome.side, sharpP: outcome.sharpP, odds: outcome.odds })),
    })),
    { targetOdds, maxLegs: body?.maxLegs ?? null },
  );
  const byId = new Map(matches.map((match) => [match.fixtureId, match]));
  const legs = optimized.legs.flatMap((leg) => {
    const match = byId.get(leg.matchId);
    const outcome = match?.outcomes.find((item) => item.side === leg.side);
    if (!match || !outcome) return [];
    const ids = shareIds(leg.side);
    return [
      {
        fixtureId: match.fixtureId,
        eventId: match.eventId,
        league: match.league,
        home: match.home,
        away: match.away,
        kickoff: match.kickoff,
        side: leg.side,
        pick: pickLabel(leg.side, match.home, match.away),
        label: DC_LABEL[leg.side],
        odds: leg.odds,
        sharpP: leg.sharpP,
        sharpLabel: outcome.sharpLabel,
        edge: leg.edge,
        marketId: ids.marketId,
        outcomeId: ids.outcomeId,
      },
    ];
  });
  const slip = slipText(legs, optimized.combinedOdds);
  return NextResponse.json({
    ok: legs.length > 0,
    error: legs.length === 0 ? "No matched Double Chance prices can reach that target." : null,
    example: board.example,
    targetMet: optimized.targetMet,
    withinBand: optimized.withinBand,
    combinedOdds: optimized.combinedOdds,
    hitChance: optimized.hitChance,
    breakEven: optimized.breakEven,
    ev: optimized.ev,
    unmatched: unmatched.length,
    legs,
    slip,
  });
}

function sharpFixtures(legs: BoardLeg[]): SharpFixture[] {
  const map = new Map<string, SharpFixture>();
  for (const leg of legs) {
    if (leg.market !== "double_chance" || !leg.sharpP) continue;
    const side: DcSide | null = dcSideFromPick(leg.pick, leg.home, leg.away);
    if (!side) continue;
    const existing = map.get(leg.fixtureId) ?? {
      fixtureId: leg.fixtureId,
      leagueId: leg.leagueId,
      league: leg.league,
      home: leg.home,
      away: leg.away,
      kickoff: leg.kickoff,
      sides: {},
    };
    existing.sides[side] = { sharpP: leg.sharpP, sharpLabel: leg.sharpLabel };
    map.set(leg.fixtureId, existing);
  }
  return [...map.values()];
}
