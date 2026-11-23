import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { getDb } from "./index";
import { fixtures, leagues, oddsSnapshots, settings, slipLegs, slips } from "./schema";
import { EXAMPLE_CREDITS, EXAMPLE_SLIPS, exampleLegs } from "@/lib/data/example";
import { LEAGUES } from "@/lib/data/leagues";

config({ path: ".env.local" });
config({ path: ".env" });

/**
 * Seeds EXAMPLE data: the design board and the six sample slips.
 * Every inserted row is marked example = true. Re-running replaces those rows.
 */
async function main() {
  const db = getDb();
  if (!db) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env.local and add a Neon connection string.");
    process.exit(1);
  }

  console.log("Seeding EXAMPLE data. These fixtures, prices, and slips are not real.");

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

  const legs = exampleLegs();
  const seen = new Set<string>();
  for (const leg of legs) {
    if (seen.has(leg.fixtureId)) continue;
    seen.add(leg.fixtureId);
    const values = {
      leagueId: leg.leagueId,
      oddsEventId: null,
      footballFixtureId: null,
      homeTeam: leg.home,
      awayTeam: leg.away,
      kickoff: new Date(leg.kickoff),
      status: "scheduled",
      example: true,
      updatedAt: new Date(),
    };
    await db.insert(fixtures).values({ id: leg.fixtureId, ...values }).onConflictDoUpdate({ target: fixtures.id, set: values });
  }

  const snapIds = legs.map((leg) => `example:${leg.id}`);
  if (snapIds.length) {
    await db.delete(oddsSnapshots).where(eq(oddsSnapshots.example, true));
  }
  await db.insert(oddsSnapshots).values(
    legs.map((leg) => ({
      id: `example:${leg.id}`,
      fixtureId: leg.fixtureId,
      market: leg.market,
      selection: leg.pick,
      line: leg.line,
      bookmaker: "consensus",
      decimalOdds: leg.bookieOdds,
      sharpP: leg.sharpP,
      sharpLabel: leg.sharpLabel,
      modelP: leg.sharpP,
      modelName: leg.sharpP ? "sharp-consensus" : null,
      manualOverride: false,
      example: true,
      capturedAt: new Date(),
    })),
  );

  await db.delete(slips).where(eq(slips.example, true));
  for (const slip of EXAMPLE_SLIPS) {
    await db.insert(slips).values({
      id: slip.id,
      bookmaker: slip.bookmaker,
      stakeNgn: slip.stake,
      combinedOdds: slip.odds,
      modelHitRate: null,
      expectedReturn: null,
      breakEvenP: null,
      status: slip.status,
      negativeEv: slip.negativeEv,
      placedOn: new Date(slip.placedOn),
      settledAt: slip.status === "pending" ? null : new Date(slip.placedOn),
      example: true,
    });
    await db.insert(slipLegs).values(
      slip.legs.map((leg, index) => ({
        id: leg.id,
        slipId: slip.id,
        fixtureId: null,
        position: index + 1,
        pick: leg.pick,
        market: leg.market,
        matchLabel: leg.match,
        sharpP: null,
        sharpLabel: "Example",
        bookieOdds: leg.odds,
        manualOverride: false,
        result: leg.result,
      })),
    );
  }

  await db.insert(settings).values({
    id: "default",
    bankrollNgn: process.env.BANKROLL_NGN ?? "50000",
    kellyFraction: "quarter",
    defaultBook: "SportyBet",
    oddsRequestsRemaining: EXAMPLE_CREDITS.remaining,
    oddsMonthlyBudget: EXAMPLE_CREDITS.budget,
    lastPullStatus: "example",
    lastPullMessage: "EXAMPLE data. Not a live pull.",
  }).onConflictDoUpdate({
    target: settings.id,
    set: {
      oddsRequestsRemaining: EXAMPLE_CREDITS.remaining,
      oddsMonthlyBudget: EXAMPLE_CREDITS.budget,
      lastPullStatus: "example",
      lastPullMessage: "EXAMPLE data. Not a live pull.",
    },
  });

  console.log(`Seeded ${seen.size} example fixtures, ${legs.length} lines, and ${EXAMPLE_SLIPS.length} slips.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
