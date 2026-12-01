import { and, eq, inArray } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { fixtures, leagues, oddsSnapshots, settings } from "@/db/schema";
import { footballStatus, fetchLeagueFixtures, matchFixture, type FootballFixture } from "./api-football";
import { isPullFresh } from "./fresh";
import { LEAGUES, leagueByOddsKey, type LeagueConfig } from "./leagues";
import { eventOddsUrl, eventsUrl, fetchEvents, fetchOdds, legsFromOddsEvents, oddsUrl, type OddsEvent } from "./odds-api";
import { gamesWithinLookahead, marketsFor, type CreditState } from "./schedule";
import type { BoardLeg } from "./types";

export type IngestResult = {
  ok: boolean;
  noop: boolean;
  reason: string | null;
  message: string;
  oddsCalls: number;
  footballCalls: number;
  fixtures: number;
  legs: number;
  creditsRemaining: number | null;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function runIngest(trigger: "cron" | "manual", fetchImpl: typeof fetch = fetch): Promise<IngestResult> {
  const oddsKey = process.env.ODDS_API_KEY;
  const footballKey = process.env.API_FOOTBALL_KEY;
  if (!oddsKey || !footballKey) {
    return {
      ok: true,
      noop: true,
      reason: "example-mode",
      message: "No API keys set. Showing example data.",
      oddsCalls: 0,
      footballCalls: 0,
      fixtures: 0,
      legs: 0,
      creditsRemaining: null,
    };
  }

  const db = getDb();
  if (!db) {
    return {
      ok: false,
      noop: true,
      reason: "no-database",
      message: "DATABASE_URL is not set, so there is nowhere to store a pull.",
      oddsCalls: 0,
      footballCalls: 0,
      fixtures: 0,
      legs: 0,
      creditsRemaining: null,
    };
  }

  await ensureSettings(db);
  const [current] = await db.select().from(settings).where(eq(settings.id, "default"));
  if (isPullFresh(current?.lastOddsPullAt ?? null, current?.lastPullStatus ?? null)) {
    return {
      ok: true,
      noop: true,
      reason: "fresh",
      message: "Last pull is still fresh, so this refresh did nothing.",
      oddsCalls: 0,
      footballCalls: 0,
      fixtures: 0,
      legs: 0,
      creditsRemaining: current?.oddsRequestsRemaining ?? null,
    };
  }

  const candidates = LEAGUES.filter((league) => league.dailyPoll);
  const due: LeagueConfig[] = [];
  for (const league of candidates) {
    const listed = await fetchEvents(eventsUrl(league.oddsApiKey, oddsKey), fetchImpl, sleep);
    if (listed && gamesWithinLookahead(listed, new Date())) due.push(league);
  }

  const footballFixtures: FootballFixture[] = [];
  let footballCalls = 0;
  let footballRemaining: number | null = null;
  let footballLimit: number | null = null;

  for (const league of due) {
    const pulled = await fetchLeagueFixtures(league, footballKey, fetchImpl, sleep);
    footballCalls += pulled.rateLimited ? 2 : 1;
    footballRemaining = pulled.remaining ?? footballRemaining;
    footballLimit = pulled.limit ?? footballLimit;
    if (pulled.rateLimited) {
      await finish(db, {
        status: "rate_limited",
        message: "API-Football returned 429. The pull stopped after one wait.",
        footballRemaining,
        footballLimit,
        oddsRemaining: current?.oddsRequestsRemaining ?? null,
        oddsUsed: current?.oddsRequestsUsed ?? null,
        oddsLast: current?.oddsRequestsLast ?? null,
      });
      return {
        ok: false,
        noop: false,
        reason: "rate_limited",
        message: "API-Football returned 429. The pull stopped after one wait.",
        oddsCalls: 0,
        footballCalls,
        fixtures: 0,
        legs: 0,
        creditsRemaining: current?.oddsRequestsRemaining ?? null,
      };
    }
    footballFixtures.push(...pulled.fixtures);
  }

  const events: OddsEvent[] = [];
  let oddsCalls = 0;
  let creditsRemaining: number | null = current?.oddsRequestsRemaining ?? null;
  let creditsUsed: number | null = current?.oddsRequestsUsed ?? null;
  let creditsLast: number | null = current?.oddsRequestsLast ?? null;
  let creditState: CreditState = { used: creditsUsed, remaining: creditsRemaining };
  let oddsErrors = 0;

  for (const league of due) {
    const choice = marketsFor(league.tier, creditState);
    if (!choice) continue;
    const url = oddsUrl(league.oddsApiKey, oddsKey, choice.markets);
    const pulled = await fetchOdds(url, fetchImpl, sleep);
    oddsCalls += pulled.rateLimited ? 2 : 1;
    creditsRemaining = pulled.credits.remaining ?? creditsRemaining;
    creditsUsed = pulled.credits.used ?? creditsUsed;
    creditsLast = pulled.credits.last ?? creditsLast;
    creditState = { used: creditsUsed, remaining: creditsRemaining };
    if (pulled.rateLimited) {
      await finish(db, {
        status: "rate_limited",
        message: "The Odds API returned 429. The pull stopped after one wait, and the rest of today's calls were skipped.",
        footballRemaining,
        footballLimit,
        oddsRemaining: creditsRemaining,
        oddsUsed: creditsUsed,
        oddsLast: creditsLast,
      });
      return {
        ok: false,
        noop: false,
        reason: "rate_limited",
        message: "The Odds API returned 429. The pull stopped after one wait, and the rest of today's calls were skipped.",
        oddsCalls,
        footballCalls,
        fixtures: 0,
        legs: 0,
        creditsRemaining,
      };
    }
    if (pulled.status >= 400) {
      oddsErrors += 1;
      console.error("odds pull skipped", league.name, pulled.status);
      continue;
    }
    events.push(...pulled.events);
  }

  if (oddsErrors > 0 && events.length === 0) {
    await finish(db, {
      status: "error",
      message: "Every odds request in this pull failed.",
      footballRemaining,
      footballLimit,
      oddsRemaining: creditsRemaining,
      oddsUsed: creditsUsed,
      oddsLast: creditsLast,
    });
    return {
      ok: false,
      noop: false,
      reason: "error",
      message: "Every odds request in this pull failed.",
      oddsCalls,
      footballCalls,
      fixtures: 0,
      legs: 0,
      creditsRemaining,
    };
  }

  await db.insert(leagues).values(
    LEAGUES.map((league) => ({
      id: league.id,
      name: league.name,
      country: league.country,
      oddsApiKey: league.oddsApiKey,
      apiFootballId: league.apiFootballId,
      dailyPoll: league.dailyPoll,
    })),
  ).onConflictDoNothing();

  const legs = legsFromOddsEvents(events);
  await writeEvents(db, events, footballFixtures, legs);

  await finish(db, {
    status: "ok",
    message: `Cached ${events.length} fixtures and ${legs.length} lines.`,
    footballRemaining,
    footballLimit,
    oddsRemaining: creditsRemaining,
    oddsUsed: creditsUsed,
    oddsLast: creditsLast,
    pulled: true,
  });

  return {
    ok: true,
    noop: false,
    reason: null,
    message: `Cached ${events.length} fixtures and ${legs.length} lines.`,
    oddsCalls,
    footballCalls,
    fixtures: events.length,
    legs: legs.length,
    creditsRemaining,
  };
}

export async function fetchAdditionalMarkets(fixtureId: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string; legs: BoardLeg[] }> {
  const oddsKey = process.env.ODDS_API_KEY;
  const db = getDb();
  if (!oddsKey || !db) {
    return { ok: false, message: "Extra markets need an Odds API key and a database.", legs: [] };
  }
  const [fixture] = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  if (!fixture?.oddsEventId) return { ok: false, message: "This fixture has no Odds API id.", legs: [] };
  const league = LEAGUES.find((item) => item.id === fixture.leagueId) ?? leagueByOddsKey(fixture.leagueId);
  if (!league) return { ok: false, message: "Unknown league.", legs: [] };

  const [current] = await db.select().from(settings).where(eq(settings.id, "default"));
  if (current?.oddsRequestsRemaining !== null && current?.oddsRequestsRemaining !== undefined && current.oddsRequestsRemaining < 4) {
    return { ok: false, message: "Fewer than 4 Odds API credits left, so extra markets were not requested.", legs: [] };
  }

  const pulled = await fetchOdds(eventOddsUrl(league.oddsApiKey, fixture.oddsEventId, oddsKey), fetchImpl, sleep);
  if (pulled.credits.remaining !== null) {
    await db.update(settings).set({
      oddsRequestsRemaining: pulled.credits.remaining,
      oddsRequestsUsed: pulled.credits.used,
      oddsRequestsLast: pulled.credits.last,
      updatedAt: new Date(),
    }).where(eq(settings.id, "default"));
  }
  if (pulled.rateLimited) {
    return { ok: false, message: "The Odds API returned 429. Extra markets were not loaded.", legs: [] };
  }
  const event = pulled.events[0];
  if (!event) return { ok: false, message: "The Odds API returned no extra markets for this match.", legs: [] };
  const legs = legsFromOddsEvents([{ ...event, id: fixture.id, sport_key: league.oddsApiKey, home_team: fixture.homeTeam, away_team: fixture.awayTeam }]).filter(
    (leg) => leg.market === "btts" || leg.market === "double_chance" || leg.line !== null,
  );
  if (legs.length) await insertLegs(db, legs);
  return { ok: true, message: legs.length ? `Added ${legs.length} lines.` : "No extra sharp lines for this match.", legs };
}

async function ensureSettings(db: Database) {
  await db.insert(settings).values({
    id: "default",
    bankrollNgn: process.env.BANKROLL_NGN && /^\d+(\.\d+)?$/.test(process.env.BANKROLL_NGN) ? process.env.BANKROLL_NGN : "50000",
  }).onConflictDoNothing();
}

async function finish(
  db: Database,
  input: {
    status: string;
    message: string;
    footballRemaining: number | null;
    footballLimit: number | null;
    oddsRemaining: number | null;
    oddsUsed: number | null;
    oddsLast: number | null;
    pulled?: boolean;
  },
) {
  const now = new Date();
  await db.update(settings).set({
    lastPullStatus: input.status,
    lastPullMessage: input.message,
    footballRequestsRemaining: input.footballRemaining,
    footballRequestsLimit: input.footballLimit,
    oddsRequestsRemaining: input.oddsRemaining,
    oddsRequestsUsed: input.oddsUsed,
    oddsRequestsLast: input.oddsLast,
    lastOddsPullAt: input.pulled ? now : undefined,
    lastFixturesPullAt: input.pulled ? now : undefined,
    updatedAt: now,
  }).where(eq(settings.id, "default"));
}

async function writeEvents(db: Database, events: OddsEvent[], footballFixtures: FootballFixture[], legs: BoardLeg[]) {
  for (const event of events) {
    const league = leagueByOddsKey(event.sport_key);
    if (!league) continue;
    const matched = matchFixture(event.home_team, event.away_team, event.commence_time, footballFixtures);
    const values = {
      leagueId: league.id,
      oddsEventId: event.id,
      footballFixtureId: matched?.fixture.id ?? null,
      homeTeam: event.home_team,
      awayTeam: event.away_team,
      kickoff: new Date(event.commence_time),
      status: matched ? footballStatus(matched.fixture.status.short) : "scheduled",
      homeScore: matched?.goals.home ?? null,
      awayScore: matched?.goals.away ?? null,
      example: false,
      updatedAt: new Date(),
    };
    await db.insert(fixtures).values({ id: event.id, ...values }).onConflictDoUpdate({ target: fixtures.id, set: values });
  }
  if (legs.length) await insertLegs(db, legs);
}

async function insertLegs(db: Database, legs: BoardLeg[]) {
  const ids = [...new Set(legs.map((leg) => leg.fixtureId))];
  if (ids.length) {
    await db.delete(oddsSnapshots).where(and(inArray(oddsSnapshots.fixtureId, ids), eq(oddsSnapshots.modelName, "sharp-consensus")));
  }
  const rows = legs.map((leg) => ({
    id: leg.id,
    fixtureId: leg.fixtureId,
    market: leg.market,
    selection: leg.pick,
    line: leg.line,
    bookmaker: "consensus",
    decimalOdds: null,
    sharpP: leg.sharpP,
    sharpLabel: leg.sharpLabel,
    modelP: leg.sharpP,
    modelName: "sharp-consensus",
    manualOverride: leg.sharpLabel === "Manual override",
    example: false,
    capturedAt: new Date(),
  }));
  for (let i = 0; i < rows.length; i += 100) {
    await db.insert(oddsSnapshots).values(rows.slice(i, i + 100));
  }
}
