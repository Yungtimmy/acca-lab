import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { buildLegs, buildSlips } from "@/db/schema";
import { footballStatus, type FootballFixture } from "@/lib/data/api-football";
import { LEAGUES } from "@/lib/data/leagues";
import { sameTeam } from "./names";

const SETTLEMENT_CALLS = 6;

export type Score = { home: number; away: number; htHome?: number | null; htAway?: number | null };

export type RecordedLeg = {
  eventId: string;
  leagueId: string;
  home: string;
  away: string;
  kickoff: string;
  marketKey: string;
  outcomeId: string;
  specifier: string | null;
  pick: string;
  odds: string;
  fairP: string | null;
  side: string;
};

export function gradeLeg(
  leg: { marketKey: string; outcomeId: string; specifier: string | null },
  score: Score | null,
): "pending" | "won" | "lost" | "void" {
  if (!score) return "pending";
  const half = leg.marketKey.startsWith("fh_");
  const home = half ? score.htHome : score.home;
  const away = half ? score.htAway : score.away;
  if (home === null || home === undefined || away === null || away === undefined) return "pending";
  if (leg.marketKey === "1x2" || leg.marketKey === "fh_1x2") {
    if (leg.outcomeId === "1") return home > away ? "won" : "lost";
    if (leg.outcomeId === "2") return home === away ? "won" : "lost";
    if (leg.outcomeId === "3") return away > home ? "won" : "lost";
  }
  if (leg.marketKey === "dc" || leg.marketKey === "fh_dc") {
    if (leg.outcomeId === "9") return home >= away ? "won" : "lost";
    if (leg.outcomeId === "10") return home !== away ? "won" : "lost";
    if (leg.outcomeId === "11") return away >= home ? "won" : "lost";
  }
  if ((leg.marketKey === "ou" || leg.marketKey === "fh_ou") && leg.specifier?.startsWith("total=")) {
    const line = Number(leg.specifier.slice("total=".length));
    if (!Number.isFinite(line)) return "pending";
    const total = home + away;
    if (total === line) return "void";
    if (leg.outcomeId === "12") return total > line ? "won" : "lost";
    if (leg.outcomeId === "13") return total < line ? "won" : "lost";
  }
  return "pending";
}

export function hitRateBySide(legs: Array<{ side: string; result: string }>): Record<string, { settled: number; won: number; hitRate: string | null }> {
  const grouped = new Map<string, { settled: number; won: number }>();
  for (const leg of legs) {
    if (leg.result !== "won" && leg.result !== "lost") continue;
    const row = grouped.get(leg.side) ?? { settled: 0, won: 0 };
    row.settled += 1;
    if (leg.result === "won") row.won += 1;
    grouped.set(leg.side, row);
  }
  return Object.fromEntries(
    [...grouped.entries()].map(([side, row]) => [side, { ...row, hitRate: row.settled ? (row.won / row.settled).toFixed(3) : null }]),
  );
}

export async function recordBuildSlip(input: {
  targetOdds: string;
  combinedOdds: string | null;
  fairHit: string | null;
  expectedReturn: string | null;
  legs: RecordedLeg[];
}): Promise<void> {
  const db = getDb();
  if (!db || input.legs.length === 0) return;
  const slipId = crypto.randomUUID();
  await db.insert(buildSlips).values({
    id: slipId,
    targetOdds: input.targetOdds,
    combinedOdds: input.combinedOdds,
    fairHit: input.fairHit,
    expectedReturn: input.expectedReturn,
  });
  await db.insert(buildLegs).values(
    input.legs.map((leg, position) => ({
      id: crypto.randomUUID(),
      slipId,
      position,
      eventId: leg.eventId,
      leagueId: leg.leagueId,
      home: leg.home,
      away: leg.away,
      kickoff: new Date(leg.kickoff),
      marketKey: leg.marketKey,
      outcomeId: leg.outcomeId,
      specifier: leg.specifier,
      pick: leg.pick,
      odds: leg.odds,
      fairP: leg.fairP,
      side: leg.side,
    })),
  );
}

export async function readBuildResults(): Promise<{
  slips: Array<{
    id: string;
    createdAt: string;
    targetOdds: string | null;
    combinedOdds: string | null;
    fairHit: string | null;
    expectedReturn: string | null;
    status: string;
    legs: Array<RecordedLeg & { result: string; homeScore: number | null; awayScore: number | null }>;
  }>;
  byRule: ReturnType<typeof hitRateBySide>;
}> {
  const db = getDb();
  if (!db) return { slips: [], byRule: {} };
  const slips = await db.select().from(buildSlips).orderBy(asc(buildSlips.createdAt));
  const legs = slips.length ? await db.select().from(buildLegs).orderBy(asc(buildLegs.position)) : [];
  const bySlip = new Map<string, typeof legs>();
  for (const leg of legs) {
    const list = bySlip.get(leg.slipId) ?? [];
    list.push(leg);
    bySlip.set(leg.slipId, list);
  }
  return {
    slips: slips.map((slip) => ({
      id: slip.id,
      createdAt: slip.createdAt.toISOString(),
      targetOdds: slip.targetOdds,
      combinedOdds: slip.combinedOdds,
      fairHit: slip.fairHit,
      expectedReturn: slip.expectedReturn,
      status: slip.status,
      legs: (bySlip.get(slip.id) ?? []).map((leg) => ({
        eventId: leg.eventId,
        leagueId: leg.leagueId,
        home: leg.home,
        away: leg.away,
        kickoff: leg.kickoff.toISOString(),
        marketKey: leg.marketKey,
        outcomeId: leg.outcomeId,
        specifier: leg.specifier,
        pick: leg.pick,
        odds: leg.odds,
        fairP: leg.fairP,
        side: leg.side,
        result: leg.result,
        homeScore: leg.homeScore,
        awayScore: leg.awayScore,
      })),
    })),
    byRule: hitRateBySide(legs.map((leg) => ({ side: leg.side, result: leg.result }))),
  };
}

export async function settleBuildResults(fetchImpl: typeof fetch = fetch): Promise<{ requests: number; settled: number }> {
  const db = getDb();
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!db || !apiKey) return { requests: 0, settled: 0 };
  const pending = await db.select().from(buildLegs).where(eq(buildLegs.result, "pending"));
  if (pending.length === 0) return { requests: 0, settled: 0 };
  const leagues = [...new Set(pending.map((leg) => leg.leagueId))].slice(0, SETTLEMENT_CALLS);
  let requests = 0;
  let settled = 0;
  for (const leagueId of leagues) {
    const league = LEAGUES.find((item) => item.id === leagueId);
    const rows = pending.filter((leg) => leg.leagueId === leagueId);
    if (!league || rows.length === 0) continue;
    const from = rows.reduce((min, leg) => (leg.kickoff < min ? leg.kickoff : min), rows[0].kickoff);
    const to = rows.reduce((max, leg) => (leg.kickoff > max ? leg.kickoff : max), rows[0].kickoff);
    requests += 1;
    const fixtures = await fetchFinished(league.apiFootballId, from, to, apiKey, fetchImpl);
    for (const leg of rows) {
      const fixture = fixtures.find(
        (item) => footballStatus(item.fixture.status.short) === "finished" && sameTeam(item.teams.home.name, leg.home) && sameTeam(item.teams.away.name, leg.away),
      );
      if (!fixture || fixture.goals.home === null || fixture.goals.away === null) continue;
      const result = gradeLeg(leg, {
        home: fixture.goals.home,
        away: fixture.goals.away,
        htHome: fixture.score?.halftime?.home ?? null,
        htAway: fixture.score?.halftime?.away ?? null,
      });
      if (result === "pending") continue;
      await db
        .update(buildLegs)
        .set({ result, homeScore: fixture.goals.home, awayScore: fixture.goals.away })
        .where(and(eq(buildLegs.id, leg.id), eq(buildLegs.result, "pending")));
      settled += 1;
    }
  }
  const stillOpen = await db.select().from(buildLegs).where(eq(buildLegs.result, "pending"));
  const openSlips = new Set(stillOpen.map((leg) => leg.slipId));
  const slips = await db.select().from(buildSlips).where(eq(buildSlips.status, "open"));
  for (const slip of slips) {
    if (openSlips.has(slip.id)) continue;
    await db.update(buildSlips).set({ status: "settled" }).where(eq(buildSlips.id, slip.id));
  }
  return { requests, settled };
}

type FinishedFixture = FootballFixture & { score?: { halftime?: { home: number | null; away: number | null } } };

async function fetchFinished(leagueId: number, from: Date, to: Date, apiKey: string, fetchImpl: typeof fetch): Promise<FinishedFixture[]> {
  const season = from.getUTCMonth() + 1 >= 7 ? from.getUTCFullYear() : from.getUTCFullYear() - 1;
  const url = new URL("https://v3.football.api-sports.io/fixtures");
  url.searchParams.set("league", String(leagueId));
  url.searchParams.set("season", String(season));
  url.searchParams.set("from", from.toISOString().slice(0, 10));
  url.searchParams.set("to", to.toISOString().slice(0, 10));
  const response = await fetchImpl(url, { headers: { "x-apisports-key": apiKey } });
  if (!response.ok) return [];
  const body = (await response.json()) as { response?: FinishedFixture[] };
  return body.response ?? [];
}
