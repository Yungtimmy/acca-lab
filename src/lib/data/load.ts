import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { fixtures, oddsSnapshots, settings, slipLegs, slips } from "@/db/schema";
import { isFailedPull } from "@/lib/ui/present";
import { exampleLegs, EXAMPLE_CREDITS, EXAMPLE_SLIPS } from "./example";
import { LEAGUES } from "./leagues";
import { BOARD_LOAD_ERROR, boardRange, resolveSlips, withoutExample } from "./schedule";
import { lagosTime } from "./time";
import type { BoardLeg, BoardPayload, LogSlip } from "./types";

const QUIET_PULL = { failed: false, lastSuccessLabel: null };

export function exampleMode(): boolean {
  return !process.env.ODDS_API_KEY || !process.env.API_FOOTBALL_KEY;
}

export async function loadBoard(): Promise<BoardPayload> {
  if (exampleMode()) {
    return {
      example: true,
      legs: exampleLegs(),
      credits: EXAMPLE_CREDITS,
      pull: QUIET_PULL,
      message: null,
      bankroll: process.env.BANKROLL_NGN ?? "50000",
      bookie: "SportyBet",
    };
  }

  const db = getDb();
  if (!db) {
    console.error("DATABASE_URL is not set.");
    return {
      example: false,
      legs: [],
      credits: { remaining: null, budget: 500, updatedLabel: "—" },
      pull: QUIET_PULL,
      message: BOARD_LOAD_ERROR,
      bankroll: process.env.BANKROLL_NGN ?? "50000",
      bookie: "SportyBet",
    };
  }

  try {
    const { from, to } = boardRange(new Date());
    const [config] = await db.select().from(settings).where(eq(settings.id, "default"));
    const rows = await db
      .select()
      .from(fixtures)
      .where(and(eq(fixtures.example, false), gte(fixtures.kickoff, from), lte(fixtures.kickoff, to)));
    const ids = rows.map((row) => row.id);
    const snaps = ids.length
      ? await db.select().from(oddsSnapshots).where(and(inArray(oddsSnapshots.fixtureId, ids), eq(oddsSnapshots.example, false)))
      : [];
    const legs = withoutExample(rowsToLegs(rows, snaps), true);
    const updated = config?.lastOddsPullAt ? lagosTime(config.lastOddsPullAt) : "—";
    return {
      example: false,
      legs,
      credits: {
        remaining: config?.oddsRequestsRemaining ?? null,
        budget: config?.oddsMonthlyBudget ?? 500,
        updatedLabel: updated,
      },
      pull: {
        failed: isFailedPull(config?.lastPullStatus),
        lastSuccessLabel: config?.lastOddsPullAt ? lagosTime(config.lastOddsPullAt) : null,
      },
      message: null,
      bankroll: config?.bankrollNgn ?? process.env.BANKROLL_NGN ?? "50000",
      bookie: config?.defaultBook ?? "SportyBet",
    };
  } catch (error) {
    console.error("board load failed", error);
    return {
      example: false,
      legs: [],
      credits: { remaining: null, budget: 500, updatedLabel: "—" },
      pull: QUIET_PULL,
      message: BOARD_LOAD_ERROR,
      bankroll: process.env.BANKROLL_NGN ?? "50000",
      bookie: "SportyBet",
    };
  }
}

type FixtureRow = typeof fixtures.$inferSelect;
type SnapRow = typeof oddsSnapshots.$inferSelect;

function rowsToLegs(rows: FixtureRow[], snaps: SnapRow[]): BoardLeg[] {
  const byFixture = new Map(rows.map((row) => [row.id, row]));
  const sharp = snaps.filter((snap) => snap.modelName === "sharp-consensus" || snap.manualOverride);
  return sharp.map((snap, index) => {
    const fixture = byFixture.get(snap.fixtureId);
    const book = snaps.find(
      (item) =>
        item.fixtureId === snap.fixtureId &&
        item.market === snap.market &&
        item.selection === snap.selection &&
        item.decimalOdds &&
        item.bookmaker !== "consensus",
    );
    return {
      id: snap.id,
      fixtureId: snap.fixtureId,
      leagueId: fixture?.leagueId ?? "",
      league: LEAGUES.find((item) => item.id === fixture?.leagueId)?.name ?? fixture?.leagueId ?? "",
      home: fixture?.homeTeam ?? "",
      away: fixture?.awayTeam ?? "",
      kickoff: fixture?.kickoff.toISOString() ?? new Date().toISOString(),
      market: snap.market as BoardLeg["market"],
      pick: snap.selection,
      line: snap.line,
      sharpP: snap.manualOverride ? snap.modelP : snap.sharpP,
      sharpLabel: snap.sharpLabel,
      bookieOdds: book?.decimalOdds ?? null,
      featured: true,
      example: false,
      boardOrder: index,
      slipOrder: index,
    };
  });
}

export async function loadSlips(): Promise<{ example: boolean; slips: LogSlip[]; note: string | null }> {
  const live = !exampleMode();
  const db = getDb();
  if (!db) {
    if (live) {
      console.error("DATABASE_URL is not set.");
      return resolveSlips([], { live: true, failed: true }, EXAMPLE_SLIPS);
    }
    return resolveSlips([], { live: false, failed: false }, EXAMPLE_SLIPS);
  }
  try {
    const rows = await db.select().from(slips);
    const ids = rows.map((row) => row.id);
    const legs = ids.length ? await db.select().from(slipLegs).where(inArray(slipLegs.slipId, ids)) : [];
    const mapped: LogSlip[] = rows
      .map((row) => ({
        id: row.id,
        placedOn: row.placedOn.toISOString(),
        bookmaker: row.bookmaker,
        stake: row.stakeNgn,
        odds: row.combinedOdds,
        status: row.status as LogSlip["status"],
        example: row.example,
        negativeEv: row.negativeEv,
        legs: legs
          .filter((leg) => leg.slipId === row.id)
          .sort((a, b) => a.position - b.position)
          .map((leg) => ({
            id: leg.id,
            pick: leg.pick,
            match: leg.matchLabel,
            market: leg.market,
            odds: leg.bookieOdds,
            result: leg.result as LogSlip["legs"][number]["result"],
          })),
      }))
      .sort((a, b) => b.placedOn.localeCompare(a.placedOn));
    return resolveSlips(mapped, { live, failed: false }, EXAMPLE_SLIPS);
  } catch (error) {
    console.error("slip load failed", error);
    return resolveSlips([], { live, failed: true }, EXAMPLE_SLIPS);
  }
}

export async function countSlips(): Promise<number> {
  const loaded = await loadSlips();
  return loaded.slips.length;
}
