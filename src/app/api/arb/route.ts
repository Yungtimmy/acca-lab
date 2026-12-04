import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { LEAGUES } from "@/lib/data/leagues";
import { readOddsCredits } from "@/lib/data/fresh";
import { lagosDate } from "@/lib/data/time";
import { bestPriceCover, doubleChanceCovers, type Cover, type DcKey, type PriceAt, type Sheet } from "@/lib/arb/covers";
import { parsePinnacleMatches, pinnacleOddsUrl, sheetFromPinnacle, type PinnacleMatch } from "@/lib/arb/pinnacle";
import { quoteArb } from "@/lib/math/arb";
import { fetchEventMarkets, fetchListed, SportyHttpError, type ListedEvent } from "@/lib/sportybet/catalog";
import { legsFromEvent } from "@/lib/sportybet/markets";
import { sameTeam } from "@/lib/sportybet/names";
import { sportyTournamentId } from "@/lib/sportybet/tournaments";

export const dynamic = "force-dynamic";

const FIXTURE_CAP = 12;
const LEAGUE_CAP = 8;
const OPPORTUNITY_CAP = 12;
const RANK: Record<string, number> = { lower: 0, top: 1, europe: 2 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type ListedRow = ListedEvent & { leagueId: string; league: string; leagueRank: number };

export type ArbLegOut = {
  book: string;
  pick: string;
  odds: string;
  stake: string;
  returns: string;
  marketId?: string;
  outcomeId?: string;
};

export type Opportunity = {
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
    return NextResponse.json({ ok: false, error: "Enter a bankroll of at least \u20a6100." }, { status: 400 });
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

  const leagues = LEAGUES.filter((league) => league.dailyPoll && sportyTournamentId(league.id)).sort(
    (a, b) => (RANK[a.tier] ?? 9) - (RANK[b.tier] ?? 9),
  );

  const inRange: ListedRow[] = [];
  let blocked = false;
  for (const league of leagues) {
    const tournamentId = sportyTournamentId(league.id);
    if (!tournamentId) continue;
    try {
      for (const event of await fetchListed(tournamentId)) {
        const day = lagosDate(new Date(event.kickoffMs));
        if (day < fromDate || day > toDate) continue;
        inRange.push({ ...event, leagueId: league.id, league: league.name, leagueRank: RANK[league.tier] ?? 9 });
      }
    } catch (error) {
      if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
    }
  }

  if (inRange.length === 0) {
    return NextResponse.json({
      ok: false,
      blocked,
      error: blocked
        ? "SportyBet blocked this network (403). Try again in a few minutes."
        : "SportyBet has no fixtures between those dates.",
      opportunities: [],
      listed: 0,
      matched: 0,
    });
  }

  inRange.sort((a, b) => a.leagueRank - b.leagueRank || a.kickoffMs - b.kickoffMs);
  const listed = inRange.slice(0, FIXTURE_CAP);

  let credits: { remaining: number | null; used: number | null; last: number | null } = { remaining: null, used: null, last: null };
  let oddsError: string | null = null;
  let calls = 0;
  const sharp = new Map<string, PinnacleMatch[]>();
  for (const leagueId of [...new Set(listed.map((row) => row.leagueId))].slice(0, LEAGUE_CAP)) {
    const league = LEAGUES.find((item) => item.id === leagueId);
    if (!league) continue;
    try {
      const response = await fetch(pinnacleOddsUrl(league.oddsApiKey, apiKey), { cache: "no-store" });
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
      sharp.set(leagueId, parsePinnacleMatches(await response.json()));
    } catch {
      oddsError = "The Odds API didn't answer.";
    }
  }

  const matched = listed.filter((row) => {
    const rows = sharp.get(row.leagueId) ?? [];
    return rows.some((pin) => sameFixture(pin, row));
  });

  const opportunities: Opportunity[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < matched.length) {
      const row = matched[cursor];
      cursor += 1;
      try {
        const pin = (sharp.get(row.leagueId) ?? []).find((item) => sameFixture(item, row));
        if (!pin) continue;
        const markets = await fetchEventMarkets(row.eventId);
        const offers = legsFromEvent(markets, ["1x2", "dc"]);
        const sporty: Sheet = {};
        const dc: Partial<Record<DcKey, PriceAt>> = {};
        for (const offer of offers) {
          if (offer.marketKey === "1x2") {
            const side = offer.outcomeId === "1" ? "home" : offer.outcomeId === "2" ? "draw" : offer.outcomeId === "3" ? "away" : null;
            if (side) sporty[side] = { odds: offer.odds, marketId: offer.marketId, outcomeId: offer.outcomeId };
          } else if (offer.marketKey === "dc") {
            const key = offer.outcomeId === "9" ? "1X" : offer.outcomeId === "11" ? "X2" : offer.outcomeId === "10" ? "12" : null;
            if (key) dc[key] = { odds: offer.odds, marketId: offer.marketId, outcomeId: offer.outcomeId };
          }
        }
        const pinnacle = sheetFromPinnacle(pin);
        const covers = [
          bestPriceCover([
            { book: "SportyBet", sheet: sporty },
            { book: "Pinnacle", sheet: pinnacle },
          ]),
          ...doubleChanceCovers(dc, pinnacle),
        ].filter((cover): cover is Cover => cover !== null);
        if (covers.length === 0) continue;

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
            })),
          };
        }
        if (!best) continue;
        opportunities.push({
          eventId: row.eventId,
          league: row.league,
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
  await Promise.all(Array.from({ length: Math.min(3, matched.length) }, () => worker()));

  opportunities.sort((a, b) => Number(a.bookPct) - Number(b.bookPct));
  const gaps = opportunities.filter((item) => item.arb).length;

  return NextResponse.json({
    ok: true,
    blocked,
    listed: listed.length,
    matched: matched.length,
    calls,
    credits,
    oddsError,
    message:
      opportunities.length === 0
        ? oddsError ?? "No fixture matched a Pinnacle 1X2 line. Nothing to compare."
        : null,
    gaps,
    opportunities: opportunities.slice(0, OPPORTUNITY_CAP),
  });
}

function sameFixture(pin: PinnacleMatch, row: ListedRow): boolean {
  const kickoff = Date.parse(pin.commence);
  if (!Number.isFinite(kickoff)) return false;
  return (
    sameTeam(pin.home, row.home) &&
    sameTeam(pin.away, row.away) &&
    lagosDate(new Date(kickoff)) === lagosDate(new Date(row.kickoffMs))
  );
}
