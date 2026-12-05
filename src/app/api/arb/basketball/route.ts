import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { readOddsCredits } from "@/lib/data/fresh";
import { lagosDate } from "@/lib/data/time";
import { basketballCovers, basketballPrices } from "@/lib/arb/basketball";
import type { Cover } from "@/lib/arb/covers";
import { parsePinnacleMatches, pinnacleOddsUrl, type PinnacleMatch } from "@/lib/arb/pinnacle";
import { quoteArb } from "@/lib/math/arb";
import { fetchEventMarkets, fetchSportListed, SportyHttpError, type SportListedEvent } from "@/lib/sportybet/catalog";
import { sameTeam } from "@/lib/sportybet/names";

export const dynamic = "force-dynamic";

/** SportyBet basketball, read as a whole sport rather than league by league. */
const BASKETBALL_SPORT_ID = "sr:sport:2";
/** Every Odds API key that carries Pinnacle basketball prices on the free plan. */
const BASKETBALL_KEYS = ["basketball_nba", "basketball_euroleague", "basketball_ncaab"];
const FIXTURE_CAP = 12;
const OPPORTUNITY_CAP = 12;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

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

  let credits: { remaining: number | null; used: number | null; last: number | null } = { remaining: null, used: null, last: null };
  let oddsError: string | null = null;
  let calls = 0;
  const sharp: PinnacleMatch[] = [];
  for (const sportKey of BASKETBALL_KEYS) {
    try {
      const response = await fetch(pinnacleOddsUrl(sportKey, apiKey, "h2h,totals"), { cache: "no-store" });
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
      sharp.push(...parsePinnacleMatches(await response.json(), { draw: false }));
    } catch {
      oddsError = "The Odds API didn't answer.";
    }
  }

  let blocked = false;
  let listed: SportListedEvent[] = [];
  try {
    listed = (await fetchSportListed(BASKETBALL_SPORT_ID)).filter((row) => {
      const day = lagosDate(new Date(row.kickoffMs));
      return day >= fromDate && day <= toDate;
    });
  } catch (error) {
    if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
  }

  const matched = listed
    .filter((row) => sharp.some((pin) => sameBasketballFixture(pin, row)))
    .sort((a, b) => a.kickoffMs - b.kickoffMs);
  const picked = matched.slice(0, FIXTURE_CAP);

  const opportunities: Opportunity[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < picked.length) {
      const row = picked[cursor];
      cursor += 1;
      try {
        const pin = sharp.find((item) => sameBasketballFixture(item, row));
        if (!pin) continue;
        const markets = await fetchEventMarkets(row.eventId);
        const sporty = basketballPrices(markets, pin.totals.map((item) => item.point));
        const best = bestCover(basketballCovers(sporty, pin), bankroll);
        if (!best) continue;
        opportunities.push({
          eventId: row.eventId,
          league: row.tournament || "Basketball",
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
    sport: "basketball",
    blocked,
    listed: listed.length,
    matched: matched.length,
    calls,
    credits,
    oddsError,
    message:
      opportunities.length === 0
        ? oddsError ??
          (listed.length === 0
            ? blocked
              ? "SportyBet blocked this network (403). Try again in a few minutes."
              : "SportyBet has no basketball fixtures between those dates."
            : "No basketball fixture matched a Pinnacle line. Nothing to compare.")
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

function sameBasketballFixture(pin: PinnacleMatch, row: SportListedEvent): boolean {
  const kickoff = Date.parse(pin.commence);
  if (!Number.isFinite(kickoff)) return false;
  return (
    sameTeam(pin.home, row.home) &&
    sameTeam(pin.away, row.away) &&
    lagosDate(new Date(kickoff)) === lagosDate(new Date(row.kickoffMs))
  );
}
