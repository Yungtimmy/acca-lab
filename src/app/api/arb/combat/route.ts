import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { readOddsCredits } from "@/lib/data/fresh";
import { lagosDate } from "@/lib/data/time";
import { fightCovers, fightPrices } from "@/lib/arb/combat";
import type { Cover } from "@/lib/arb/covers";
import { parsePinnacleMatches, pinnacleOddsUrl, type PinnacleMatch } from "@/lib/arb/pinnacle";
import { quoteArb } from "@/lib/math/arb";
import { fetchEventMarkets, fetchSportListed, SportyHttpError, type SportListedEvent } from "@/lib/sportybet/catalog";
import { sameFighter } from "@/lib/sportybet/names";

export const dynamic = "force-dynamic";

/** SportyBet lists boxing and MMA as separate sports; The Odds API has one key each. */
const COMBAT_SPORTS = [
  { board: "sr:sport:117", oddsKey: "mma_mixed_martial_arts", label: "MMA" },
  { board: "sr:sport:10", oddsKey: "boxing_boxing", label: "Boxing" },
] as const;

const FIXTURE_CAP = 8;
const OPPORTUNITY_CAP = 12;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type CombatRow = SportListedEvent & { sport: string };

type ArbLegOut = {
  book: string;
  pick: string;
  odds: string;
  stake: string;
  returns: string;
  marketId?: string;
  outcomeId?: string;
  specifier?: string | null;
};

type Opportunity = {
  eventId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  structure: string;
  bookPct: string;
  margin: string;
  arb: boolean;
  legs: ArbLegOut[];
};

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as {
    bankroll?: string;
    fromDate?: string;
    toDate?: string;
  } | null;
  const bankroll = String(body?.bankroll ?? "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(bankroll) || Number(bankroll) < 100) {
    return NextResponse.json({ ok: false, error: "Enter a bankroll of at least ₦100." }, { status: 400 });
  }
  const fromDate = body?.fromDate ?? "";
  const toDate = body?.toDate ?? "";
  if (!DAY.test(fromDate) || !DAY.test(toDate) || fromDate > toDate) {
    return NextResponse.json({ ok: false, error: "Pick a first and last match date, with the last on or after the first." }, { status: 400 });
  }
  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        error: "Add ODDS_API_KEY to compare Pinnacle prices. Without it there is nothing to compare SportyBet against.",
      },
      { status: 400 },
    );
  }

  let blocked = false;
  const inRange: CombatRow[] = [];
  for (const sport of COMBAT_SPORTS) {
    try {
      const rows = await fetchSportListed(sport.board);
      for (const row of rows) {
        const day = lagosDate(new Date(row.kickoffMs));
        if (day < fromDate || day > toDate) continue;
        inRange.push({ ...row, sport: sport.label });
      }
    } catch (error) {
      if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
    }
  }

  if (inRange.length === 0) {
    return NextResponse.json({
      ok: true,
      sport: "combat",
      blocked,
      listed: 0,
      matched: 0,
      calls: 0,
      credits: { remaining: null, used: null, last: null },
      oddsError: null,
      message: blocked
        ? "SportyBet blocked this network (403). Try again in a few minutes."
        : "SportyBet has no boxing or MMA bouts between those dates.",
      gaps: 0,
      opportunities: [],
    });
  }

  let credits: { remaining: number | null; used: number | null; last: number | null } = { remaining: null, used: null, last: null };
  let oddsError: string | null = null;
  let calls = 0;
  let sharpCount = 0;
  const sharp = new Map<string, PinnacleMatch[]>();
  for (const sport of COMBAT_SPORTS) {
    if (!inRange.some((row) => row.sport === sport.label)) continue;
    try {
      const response = await fetch(pinnacleOddsUrl(sport.oddsKey, apiKey, "h2h,totals"), { cache: "no-store" });
      calls += 1;
      const next = readOddsCredits(response.headers);
      credits = {
        remaining: next.remaining ?? credits.remaining,
        used: next.used ?? credits.used,
        last: next.last ?? credits.last,
      };
      if (!response.ok) {
        oddsError =
          response.status === 401
            ? "The Odds API refused the key. Check ODDS_API_KEY in Vercel."
            : `The Odds API returned HTTP ${response.status}.`;
        continue;
      }
      const rows = parsePinnacleMatches(await response.json(), { draw: false });
      sharpCount += rows.length;
      sharp.set(sport.label, rows);
    } catch {
      oddsError = "The Odds API didn't answer.";
    }
  }

  const matched = inRange
    .filter((row) => (sharp.get(row.sport) ?? []).some((pin) => sameFight(pin, row)))
    .sort((a, b) => a.kickoffMs - b.kickoffMs);
  const perSport = new Map<string, number>();
  const picked = matched.filter((row) => {
    const used = perSport.get(row.sport) ?? 0;
    if (used >= FIXTURE_CAP) return false;
    perSport.set(row.sport, used + 1);
    return true;
  });

  const opportunities: Opportunity[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < picked.length) {
      const row = picked[cursor];
      cursor += 1;
      try {
        const pin = (sharp.get(row.sport) ?? []).find((item) => sameFight(item, row));
        if (!pin) continue;
        const markets = await fetchEventMarkets(row.eventId);
        const sporty = fightPrices(markets, pin.totals.map((item) => item.point));
        const best = bestCover(fightCovers(sporty, pin), bankroll);
        if (!best) continue;
        opportunities.push({
          eventId: row.eventId,
          league: row.tournament || row.sport,
          home: row.home,
          away: row.away,
          kickoff: new Date(row.kickoffMs).toISOString(),
          structure: best.cover.label,
          bookPct: best.bookPct,
          margin: best.margin,
          arb: best.arb,
          legs: best.legs,
        });
      } catch (error) {
        if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, picked.length) }, () => worker()));

  opportunities.sort((a, b) => Number(a.bookPct) - Number(b.bookPct));
  const gaps = opportunities.filter((item) => item.arb).length;

  return NextResponse.json({
    ok: true,
    sport: "combat",
    blocked,
    listed: inRange.length,
    matched: matched.length,
    calls,
    credits,
    oddsError,
    message:
      opportunities.length === 0
        ? oddsError ??
          (sharpCount === 0
            ? "The Odds API has no Pinnacle prices for these fights, so there is nothing to compare."
            : "No fight matched a Pinnacle line. Nothing to compare.")
        : null,
    gaps,
    opportunities: opportunities.slice(0, OPPORTUNITY_CAP),
  });
}

function bestCover(
  covers: Cover[],
  bankroll: string,
): { cover: Cover; bookPct: string; margin: string; arb: boolean; legs: ArbLegOut[] } | null {
  let best: { cover: Cover; bookPct: string; margin: string; arb: boolean; legs: ArbLegOut[] } | null = null;
  for (const cover of covers) {
    const quote = quoteArb(
      cover.legs.map((leg) => ({ book: leg.book, pick: leg.pick, odds: leg.odds })),
      bankroll,
    );
    if (best && Number(best.bookPct) <= Number(quote.bookPct.toFixed(6))) continue;
    best = {
      cover,
      bookPct: quote.bookPct.toFixed(6),
      margin: quote.margin.toFixed(6),
      arb: quote.arb,
      legs: quote.legs.map((leg, index) => ({
        book: leg.book,
        pick: leg.pick,
        odds: String(leg.odds),
        stake: leg.stake.toFixed(2),
        returns: leg.returns.toFixed(2),
        marketId: cover.legs[index].marketId,
        outcomeId: cover.legs[index].outcomeId,
        specifier: cover.legs[index].specifier ?? null,
      })),
    };
  }
  return best;
}

function sameFight(pin: PinnacleMatch, row: SportListedEvent): boolean {
  const kickoff = Date.parse(pin.commence);
  if (!Number.isFinite(kickoff)) return false;
  return (
    sameFighter(pin.home, row.home) &&
    sameFighter(pin.away, row.away) &&
    lagosDate(new Date(kickoff)) === lagosDate(new Date(row.kickoffMs))
  );
}
