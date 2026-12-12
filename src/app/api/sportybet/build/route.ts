import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { loadBoard } from "@/lib/data/load";
import { LEAGUES, type LeagueTier } from "@/lib/data/leagues";
import { lagosDate } from "@/lib/data/time";
import { deriveDoubleChance } from "@/lib/math/devig";
import { fetchEventMarkets, fetchListed, SportyHttpError, type ListedEvent } from "@/lib/sportybet/catalog";
import { applyMinSharp, chooseFixtures, dropRows, emptyTally, leagueCapDrops, noteDrop, type DropTally } from "@/lib/sportybet/coverage";
import { MAX_LEGS_PER_LEAGUE, reviewCandidate, sideOf } from "@/lib/sportybet/gates";
import { leagueTrust } from "@/lib/sportybet/league-trust";
import { sameTeam } from "@/lib/sportybet/names";
import { filterOffers, findBuildOutcome, legsFromEvent, marketByKey, tabForOutcome, type BuildOutcome, type LineChoice, type MarketKey, type Offer } from "@/lib/sportybet/markets";
import { optimizeSlip } from "@/lib/sportybet/optimize";
import { recordBuildSlip } from "@/lib/sportybet/results";
import { slipText } from "@/lib/sportybet/share";
import { sportyTournamentId } from "@/lib/sportybet/tournaments";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Every fixture in the date range is priced, sharp-matched ones first. This used to stop
 * at 12 fixtures, which after the value and draw gates often left one usable match,
 * so the slip came back with a single leg well short of the target.
 * The budget only stops a very wide date range from running past the function limit.
 */
const PRICE_BUDGET_MS = 40_000;
const PRICE_WORKERS = 6;

const RANK: Record<string, number> = { lower: 0, top: 1, europe: 2 };

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    markets?: string[];
    lines?: Partial<Record<MarketKey, LineChoice>>;
    picks?: Array<{ marketKey?: string; outcomeId?: string; line?: string | null }>;
    targetOdds?: string;
    maxLegs?: number | null;
    fromDate?: string;
    toDate?: string;
    minSharp?: number | null;
    onePerMatch?: boolean;
  } | null;
  const picks = parsePicks(body?.picks);
  if (picks.length === 0) return NextResponse.json({ ok: false, error: "Pick at least one outcome." }, { status: 400 });
  const markets = [...new Set(picks.map((pick) => pick.marketKey))];
  const lines = linesFor(picks);
  const targetOdds = body?.targetOdds ?? "";
  if (!/^\d+(\.\d+)?$/.test(targetOdds) || Number(targetOdds) <= 1) {
    return NextResponse.json({ ok: false, error: "Set a target above 1." }, { status: 400 });
  }
  if (body?.maxLegs !== null && body?.maxLegs !== undefined) {
    if (typeof body.maxLegs !== "number" || !Number.isInteger(body.maxLegs) || body.maxLegs < 1) {
      return NextResponse.json({ ok: false, error: "Max legs should be a whole number of 1 or more, or left out." }, { status: 400 });
    }
  }
  const fromDate = body?.fromDate ?? "";
  const toDate = body?.toDate ?? "";
  if (!isLagosDay(fromDate) || !isLagosDay(toDate) || fromDate > toDate) {
    return NextResponse.json({ ok: false, error: "Pick a first and last match date, with the last on or after the first." }, { status: 400 });
  }

  const leagues = LEAGUES.filter((league) => league.dailyPoll && sportyTournamentId(league.id)).sort(
    (a, b) => (RANK[a.tier] ?? 9) - (RANK[b.tier] ?? 9),
  );
  const inRange: Array<ListedEvent & { leagueId: string; league: string; leagueRank: number }> = [];
  let blocked = false;
  let anyListed = 0;
  for (const league of leagues) {
    const tournamentId = sportyTournamentId(league.id);
    if (!tournamentId) continue;
    try {
      const events = await fetchListed(tournamentId);
      for (const event of events) {
        anyListed += 1;
        const day = lagosDate(new Date(event.kickoffMs));
        if (day < fromDate || day > toDate) continue;
        inRange.push({ ...event, leagueId: league.id, league: league.name, leagueRank: RANK[league.tier] ?? 9 });
      }
    } catch (error) {
      if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
    }
  }
  const sharp = await sharpIndex();
  const listed = chooseFixtures(inRange, (event) => sharp.some((row) => sameFixture(row, event)), inRange.length);
  if (listed.length === 0) {
    return NextResponse.json({
      ok: false,
      blocked,
      error: blocked
        ? "SportyBet blocked this network (403). Copy the slip once prices load."
        : anyListed > 0
          ? "SportyBet has no fixtures between those dates."
          : "SportyBet didn't return fixtures.",
      legs: [],
      slip: "",
    });
  }

  const tally = emptyTally();
  const prepared: Array<{ event: (typeof listed)[number]; offers: PricedOffer[] }> = [];
  let cursor = 0;
  let priced = 0;
  const deadline = Date.now() + PRICE_BUDGET_MS;
  async function worker() {
    while (cursor < listed.length && Date.now() < deadline) {
      const index = cursor;
      cursor += 1;
      const event = listed[index];
      try {
        const marketsOnEvent = await fetchEventMarkets(event.eventId);
        priced += 1;
        const offers = acceptedOffers(filterOffers(legsFromEvent(marketsOnEvent, markets, lines), picks), event, sharp, markets, tally);
        if (offers.length) prepared.push({ event, offers });
      } catch (error) {
        if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PRICE_WORKERS, listed.length) }, () => worker()));

  const minSharp = body?.minSharp ?? 0;
  const floored = applyMinSharp(prepared, minSharp);
  const pool = floored.groups;

  const optimized = optimizeSlip(
    pool.map(({ event, offers }) => ({
      matchId: event.eventId,
      outcomes: offers.map((offer) => ({
        side: offerKey(offer),
        marketKey: offer.marketKey,
        sharpP: offer.impliedP,
        odds: offer.odds,
        leagueRank: event.leagueRank,
        leagueId: event.leagueId,
        kickoffMs: event.kickoffMs,
        fair: offer.fair,
      })),
    })),
    { targetOdds, maxLegs: body?.maxLegs ?? null, minSharp: floored.relaxed ? 0 : minSharp, onePerMatch: body?.onePerMatch !== false },
  );
  const byEvent = new Map(pool.map((item) => [item.event.eventId, item]));
  const legs = optimized.legs.flatMap((leg) => {
    const row = byEvent.get(leg.matchId);
    const offer = row?.offers.find((item) => offerKey(item) === leg.side);
    if (!row || !offer) return [];
    return [
      {
        eventId: row.event.eventId,
        league: row.event.league,
        home: row.event.home,
        away: row.event.away,
        kickoff: new Date(row.event.kickoffMs).toISOString(),
        marketKey: offer.marketKey,
        marketId: offer.marketId,
        outcomeId: offer.outcomeId,
        specifier: offer.specifier,
        pick: labelFor(offer) ?? offer.pick,
        odds: leg.odds,
        sharpP: leg.sharpP,
        fair: offer.fair,
        modeled: offer.fair,
        group: tabForOffer(offer),
        implied: offer.fair ? "sharp 1X2" : "implied",
      },
    ];
  });
  const fairSlip = legs.length > 0 && legs.every((leg) => leg.fair);
  if (legs.length > 0) {
    await recordBuildSlip({
      targetOdds,
      combinedOdds: optimized.combinedOdds,
      fairHit: fairSlip ? optimized.hitChance : null,
      expectedReturn: fairSlip ? optimized.ev : null,
      legs: legs.map((leg) => ({
        eventId: leg.eventId,
        leagueId: byEvent.get(leg.eventId)?.event.leagueId ?? "",
        home: leg.home,
        away: leg.away,
        kickoff: leg.kickoff,
        marketKey: leg.marketKey,
        outcomeId: leg.outcomeId,
        specifier: leg.specifier,
        pick: leg.pick,
        odds: leg.odds,
        fairP: leg.fair ? leg.sharpP : null,
        side: sideOf(leg.marketKey, leg.outcomeId),
      })),
    }).catch(() => undefined);
  }
  const selectedIds = new Set(optimized.legs.map((leg) => leg.matchId));
  const drops = {
    sharpFixtures: sharp.length,
    listed: inRange.length,
    priced,
    matched: listed.filter((event) => sharp.some((row) => sameFixture(row, event))).length,
    rows: dropRows({
      gates: tally,
      minSharp: floored.dropped,
      minSharpRelaxed: floored.relaxed,
      leagueCap: leagueCapDrops(
        pool.map((item) => item.event.leagueId),
        pool.map((item) => selectedIds.has(item.event.eventId)),
        MAX_LEGS_PER_LEAGUE,
      ),
      eventCap: Math.max(0, inRange.length - priced),
    }),
  };
  return NextResponse.json({
    ok: legs.length > 0,
    blocked,
    error: legs.length === 0 ? "No prices in the markets you picked can reach that target." : null,
    targetMet: optimized.targetMet,
    withinBand: optimized.withinBand,
    combinedOdds: optimized.combinedOdds,
    hitChance: fairSlip ? optimized.hitChance : null,
    breakEven: optimized.breakEven,
    ev: fairSlip ? optimized.ev : null,
    modeled: fairSlip,
    legs,
    slip: slipText(legs, optimized.combinedOdds),
    drops,
  });
}

function parsePicks(value: Array<{ marketKey?: string; outcomeId?: string; line?: string | null }> | undefined): BuildOutcome[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const picks: BuildOutcome[] = [];
  for (const item of value) {
    const line = item?.line === undefined || item.line === null || item.line === "" ? null : String(item.line);
    const found = findBuildOutcome(String(item?.marketKey ?? ""), String(item?.outcomeId ?? ""), line);
    if (!found || seen.has(found.id)) continue;
    seen.add(found.id);
    picks.push(found);
  }
  return picks;
}

function linesFor(picks: BuildOutcome[]): Partial<Record<MarketKey, LineChoice>> {
  const lines: Partial<Record<MarketKey, string[]>> = {};
  for (const pick of picks) {
    if (!pick.line) continue;
    const list = lines[pick.marketKey] ?? [];
    if (!list.includes(pick.line)) list.push(pick.line);
    lines[pick.marketKey] = list;
  }
  return lines;
}

function matchingPick(offer: Offer): BuildOutcome | undefined {
  return findBuildOutcome(offer.marketKey, offer.outcomeId, specifierLine(offer.specifier));
}

function labelFor(offer: Offer): string | undefined {
  return matchingPick(offer)?.label;
}

function tabForOffer(offer: Offer): string {
  const pick = matchingPick(offer);
  const tab = pick ? tabForOutcome(pick) : undefined;
  return tab?.label ?? marketByKey(offer.marketKey)?.group ?? "Half";
}

function specifierLine(specifier: string | null): string | null {
  if (!specifier) return null;
  const eq = specifier.indexOf("=");
  return eq === -1 ? specifier : specifier.slice(eq + 1);
}

function isLagosDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function offerKey(offer: Offer): string {
  return `${offer.marketId}:${offer.specifier ?? ""}:${offer.outcomeId}`;
}

type Sharp1x2 = { homeName: string; awayName: string; kickoff: number; home: string; draw: string; away: string; over25: string | null };

async function sharpIndex(): Promise<Sharp1x2[]> {
  const index: Sharp1x2[] = [];
  try {
    const board = await loadBoard();
    const grouped = new Map<string, { home: string; away: string; kickoff: number; homeP?: string; drawP?: string; awayP?: string; over25?: string }>();
    for (const leg of board.legs) {
      if (!leg.sharpP) continue;
      const row = grouped.get(leg.fixtureId) ?? {
        home: leg.home,
        away: leg.away,
        kickoff: new Date(leg.kickoff).getTime(),
      };
      if (leg.market === "h2h") {
        const pick = leg.pick.toLowerCase();
        if (pick === "draw") row.drawP = leg.sharpP;
        else if (sameTeam(leg.pick, leg.home)) row.homeP = leg.sharpP;
        else if (sameTeam(leg.pick, leg.away)) row.awayP = leg.sharpP;
      } else if (leg.market === "totals" && leg.line === "2.50" && leg.pick.toLowerCase().startsWith("over")) {
        row.over25 = leg.sharpP;
      }
      grouped.set(leg.fixtureId, row);
    }
    for (const row of grouped.values()) {
      if (!row.homeP || !row.drawP || !row.awayP) continue;
      index.push({
        homeName: row.home,
        awayName: row.away,
        kickoff: row.kickoff,
        home: row.homeP,
        draw: row.drawP,
        away: row.awayP,
        over25: row.over25 ?? null,
      });
    }
  } catch {
    return index;
  }
  return index;
}

type PricedOffer = Offer & {
  fair: boolean;
  homeP: string | null;
  drawP: string | null;
  awayP: string | null;
};

function sameFixture(row: Sharp1x2, event: { home: string; away: string; kickoffMs: number }): boolean {
  return (
    sameTeam(row.homeName, event.home) &&
    sameTeam(row.awayName, event.away) &&
    lagosDate(new Date(row.kickoff)) === lagosDate(new Date(event.kickoffMs))
  );
}

function acceptedOffers(
  offers: Offer[],
  event: ListedEvent & { leagueId: string },
  sharp: Sharp1x2[],
  selected: MarketKey[],
  tally: DropTally,
): PricedOffer[] {
  const found = sharp.find((row) => sameFixture(row, event));
  const derived = found ? deriveDoubleChance(found.home, found.draw, found.away) : null;
  const tier = (LEAGUES.find((league) => league.id === event.leagueId)?.tier ?? "other") as LeagueTier | "other";
  const priced: PricedOffer[] = [];
  for (const offer of offers) {
    const fairText = scaleTrust(fairPrice(offer, found, derived), event.leagueId);
    const review = reviewCandidate({
      leagueId: event.leagueId,
      tier,
      marketKey: offer.marketKey,
      side: sideOf(offer.marketKey, offer.outcomeId),
      odds: Number(offer.odds),
      fairP: fairText === null ? null : Number(fairText),
      homeP: found ? Number(found.home) : null,
      drawP: found ? Number(found.draw) : null,
      awayP: found ? Number(found.away) : null,
      over25: found?.over25 ? Number(found.over25) : null,
      explicit: selected.includes(offer.marketKey),
    });
    noteDrop(tally, review.dropped);
    if (!review.ok) continue;
    priced.push({
      ...offer,
      impliedP: fairText ?? offer.impliedP,
      fair: fairText !== null,
      homeP: found?.home ?? null,
      drawP: found?.draw ?? null,
      awayP: found?.away ?? null,
    });
  }
  return priced;
}

function scaleTrust(fair: string | null, leagueId: string): string | null {
  if (fair === null) return null;
  return (Number(fair) * leagueTrust(leagueId)).toFixed(6);
}

function fairPrice(
  offer: Offer,
  found: Sharp1x2 | undefined,
  derived: ReturnType<typeof deriveDoubleChance> | null,
): string | null {
  if (!found || !derived) return null;
  if (offer.marketKey === "1x2" && offer.outcomeId === "1") return found.home;
  if (offer.marketKey === "1x2" && offer.outcomeId === "2") return found.draw;
  if (offer.marketKey === "1x2" && offer.outcomeId === "3") return found.away;
  if (offer.marketKey === "dc" && offer.outcomeId === "9") return derived.homeOrDraw.toFixed(6);
  if (offer.marketKey === "dc" && offer.outcomeId === "10") return derived.homeOrAway.toFixed(6);
  if (offer.marketKey === "dc" && offer.outcomeId === "11") return derived.awayOrDraw.toFixed(6);
  return null;
}
