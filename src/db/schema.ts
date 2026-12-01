import { sql } from "drizzle-orm";
import { boolean, index, integer, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const leagues = pgTable("leagues", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  country: text("country"),
  oddsApiKey: text("odds_api_key").notNull(),
  apiFootballId: integer("api_football_id").notNull(),
  dailyPoll: boolean("daily_poll").notNull().default(false),
});

export const fixtures = pgTable(
  "fixtures",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => leagues.id),
    oddsEventId: text("odds_event_id"),
    footballFixtureId: integer("football_fixture_id"),
    homeTeam: text("home_team").notNull(),
    awayTeam: text("away_team").notNull(),
    kickoff: timestamp("kickoff", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("scheduled"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    example: boolean("example").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("fixtures_kickoff_idx").on(table.kickoff), index("fixtures_odds_event_idx").on(table.oddsEventId)],
);

export const oddsSnapshots = pgTable(
  "odds_snapshots",
  {
    id: text("id").primaryKey(),
    fixtureId: text("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    market: text("market").notNull(),
    selection: text("selection").notNull(),
    line: numeric("line", { precision: 8, scale: 2 }),
    bookmaker: text("bookmaker").notNull(),
    decimalOdds: numeric("decimal_odds", { precision: 12, scale: 6 }),
    sharpP: numeric("sharp_p", { precision: 10, scale: 6 }),
    sharpLabel: text("sharp_label").notNull(),
    /** Reserved for a later Poisson / xG model. v1 copies the sharp chance, or a manual override. */
    modelP: numeric("model_p", { precision: 10, scale: 6 }),
    modelName: text("model_name"),
    manualOverride: boolean("manual_override").notNull().default(false),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    example: boolean("example").notNull().default(false),
  },
  (table) => [index("odds_fixture_idx").on(table.fixtureId)],
);

export const slips = pgTable("slips", {
  id: text("id").primaryKey(),
  bookmaker: text("bookmaker").notNull(),
  stakeNgn: numeric("stake_ngn", { precision: 14, scale: 2 }).notNull(),
  combinedOdds: numeric("combined_odds", { precision: 14, scale: 6 }).notNull(),
  modelHitRate: numeric("model_hit_rate", { precision: 10, scale: 6 }),
  expectedReturn: numeric("expected_return", { precision: 12, scale: 6 }),
  breakEvenP: numeric("break_even_p", { precision: 10, scale: 6 }),
  status: text("status").notNull().default("pending"),
  negativeEv: boolean("negative_ev").notNull().default(false),
  placedOn: timestamp("placed_on", { withTimezone: true }).notNull(),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  example: boolean("example").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const slipLegs = pgTable(
  "slip_legs",
  {
    id: text("id").primaryKey(),
    slipId: text("slip_id")
      .notNull()
      .references(() => slips.id, { onDelete: "cascade" }),
    fixtureId: text("fixture_id"),
    position: integer("position").notNull(),
    pick: text("pick").notNull(),
    market: text("market").notNull(),
    matchLabel: text("match_label").notNull(),
    line: numeric("line", { precision: 8, scale: 2 }),
    sharpP: numeric("sharp_p", { precision: 10, scale: 6 }),
    sharpLabel: text("sharp_label").notNull(),
    bookieOdds: numeric("bookie_odds", { precision: 12, scale: 6 }).notNull(),
    manualOverride: boolean("manual_override").notNull().default(false),
    result: text("result").notNull().default("pending"),
  },
  (table) => [index("slip_legs_slip_idx").on(table.slipId)],
);

export const buildSlips = pgTable("build_slips", {
  id: text("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  targetOdds: numeric("target_odds", { precision: 12, scale: 4 }),
  combinedOdds: numeric("combined_odds", { precision: 14, scale: 6 }),
  fairHit: numeric("fair_hit", { precision: 10, scale: 6 }),
  expectedReturn: numeric("expected_return", { precision: 12, scale: 6 }),
  shareCode: text("share_code"),
  status: text("status").notNull().default("open"),
});

export const buildLegs = pgTable(
  "build_legs",
  {
    id: text("id").primaryKey(),
    slipId: text("slip_id")
      .notNull()
      .references(() => buildSlips.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    eventId: text("event_id").notNull(),
    leagueId: text("league_id").notNull(),
    home: text("home").notNull(),
    away: text("away").notNull(),
    kickoff: timestamp("kickoff", { withTimezone: true }).notNull(),
    marketKey: text("market_key").notNull(),
    outcomeId: text("outcome_id").notNull(),
    specifier: text("specifier"),
    pick: text("pick").notNull(),
    odds: numeric("odds", { precision: 12, scale: 6 }).notNull(),
    fairP: numeric("fair_p", { precision: 10, scale: 6 }),
    side: text("side").notNull(),
    result: text("result").notNull().default("pending"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
  },
  (table) => [index("build_legs_slip_idx").on(table.slipId), index("build_legs_result_idx").on(table.result)],
);

export const settings = pgTable("settings", {
  id: text("id").primaryKey().default("default"),
  bankrollNgn: numeric("bankroll_ngn", { precision: 14, scale: 2 }).notNull().default("50000"),
  kellyFraction: text("kelly_fraction").notNull().default("quarter"),
  defaultBook: text("default_book").notNull().default("SportyBet"),
  oddsRequestsRemaining: integer("odds_requests_remaining"),
  oddsRequestsUsed: integer("odds_requests_used"),
  oddsRequestsLast: integer("odds_requests_last"),
  oddsMonthlyBudget: integer("odds_monthly_budget").notNull().default(500),
  footballRequestsRemaining: integer("football_requests_remaining"),
  footballRequestsLimit: integer("football_requests_limit"),
  lastOddsPullAt: timestamp("last_odds_pull_at", { withTimezone: true }),
  lastFixturesPullAt: timestamp("last_fixtures_pull_at", { withTimezone: true }),
  lastPullStatus: text("last_pull_status"),
  lastPullMessage: text("last_pull_message"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
});
