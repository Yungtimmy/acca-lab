import type { BoardLeg, LogLeg, LogSlip, MarketKey } from "./types";
import { lagosKickoff } from "./time";

/**
 * EXAMPLE DATA. These fixtures, prices, and slips are invented for the
 * design and for running the app with no API keys. They are not a record
 * of anyone's betting, and they are not sharp prices from Pinnacle or Betfair.
 */

type Seed = {
  id: string;
  fixtureId: string;
  leagueId: string;
  league: string;
  home: string;
  away: string;
  time: string;
  day?: number;
  market: MarketKey;
  pick: string;
  line?: string;
  sharpP: string | null;
  sharpLabel: string;
  bookieOdds: string | null;
  featured?: boolean;
  boardOrder: number;
  slipOrder: number;
};

const SEEDS: Seed[] = [
  ["ex-newcastle-dc", "ex-newcastle", "epl", "Premier League", "Newcastle", "Wolves", "16:00", "double_chance", "Newcastle or draw", "0.910", "Pinnacle", "1.12", 1, 4],
  ["ex-arsenal-dc", "ex-arsenal", "epl", "Premier League", "Arsenal", "Brentford", "20:00", "double_chance", "Arsenal or draw", "0.941", "Derived from 1X2", "1.08", 2, 1],
  ["ex-city-ou", "ex-city", "epl", "Premier League", "Man City", "Fulham", "18:30", "totals", "Over 1.5", "0.862", "Pinnacle + Betfair", "1.18", 3, 3],
  ["ex-villa-ou", "ex-villa", "epl", "Premier League", "Aston Villa", "Leeds", "16:00", "totals", "Over 0.5", "0.965", "Pinnacle + Betfair", "1.04", 4, 5],
  ["ex-burnley-ah", "ex-chelsea", "epl", "Premier League", "Chelsea", "Burnley", "16:00", "spreads", "Burnley +4", "0.955", "Pinnacle", "1.05", 5, 2],
  ["ex-getafe-ah", "ex-madrid", "laliga", "La Liga", "Real Madrid", "Getafe", "21:00", "spreads", "Getafe +4", "0.940", "Pinnacle", "1.06", 6, 6],
  ["ex-inter-dc", "ex-inter", "seriea", "Serie A", "Inter", "Lecce", "20:45", "double_chance", "Inter or draw", "0.925", "Derived from 1X2", "1.07", 7, 8],
  ["ex-bayern-ou", "ex-bayern", "bundesliga", "Bundesliga", "Bayern", "Mainz", "18:30", "totals", "Over 1.5", "0.890", "Pinnacle + Betfair", "1.10", 8, 7],
  ["ex-napoli-ou", "ex-napoli", "seriea", "Serie A", "Napoli", "Cagliari", "18:00", "totals", "Under 4.5", "0.870", "Pinnacle", "1.12", 9, 10],
  ["ex-angers-ah", "ex-psg", "ligue1", "Ligue 1", "PSG", "Angers", "21:05", "spreads", "Angers +4", "0.900", "Pinnacle", "1.08", 10, 9],
  ["ex-liverpool-btts", "ex-liverpool", "epl", "Premier League", "Liverpool", "Everton", "17:30", "btts", "No", "0.452", "Pinnacle + Betfair", null, 11, 11],
  ["ex-spurs-ah", "ex-spurs", "epl", "Premier League", "Spurs", "Brighton", "19:00", "spreads", "Brighton +4", null, "No sharp line", null, 12, 12],
].map((row) => {
  const [id, fixtureId, leagueId, league, home, away, time, market, pick, sharpP, sharpLabel, bookieOdds, boardOrder, slipOrder] = row;
  return {
    id,
    fixtureId,
    leagueId,
    league,
    home,
    away,
    time,
    market,
    pick,
    line: market === "spreads" ? "4" : market === "totals" ? String(pick).split(" ")[1] ?? null : null,
    sharpP,
    sharpLabel,
    bookieOdds,
    featured: true,
    boardOrder,
    slipOrder,
  } as Seed;
});

const EXTRAS: Seed[] = [
  {
    id: "ex-city-dc",
    fixtureId: "ex-city",
    leagueId: "epl",
    league: "Premier League",
    home: "Man City",
    away: "Fulham",
    time: "18:30",
    market: "double_chance",
    pick: "Man City or draw",
    sharpP: "0.968",
    sharpLabel: "Derived from 1X2",
    bookieOdds: "1.04",
    featured: false,
    boardOrder: 20,
    slipOrder: 13,
  },
  {
    id: "ex-arsenal-1x2",
    fixtureId: "ex-arsenal",
    leagueId: "epl",
    league: "Premier League",
    home: "Arsenal",
    away: "Brentford",
    time: "20:00",
    market: "h2h",
    pick: "Arsenal",
    sharpP: "0.784",
    sharpLabel: "Pinnacle + Betfair",
    bookieOdds: null,
    featured: false,
    boardOrder: 21,
    slipOrder: 14,
  },
  {
    id: "ex-tomorrow-dc",
    fixtureId: "ex-tomorrow-liverpool",
    leagueId: "epl",
    league: "Premier League",
    home: "Liverpool",
    away: "Wolves",
    time: "20:00",
    day: 1,
    market: "double_chance",
    pick: "Liverpool or draw",
    sharpP: "0.902",
    sharpLabel: "Pinnacle",
    bookieOdds: "1.14",
    featured: true,
    boardOrder: 30,
    slipOrder: 30,
  },
  {
    id: "ex-tomorrow-ou",
    fixtureId: "ex-tomorrow-roma",
    leagueId: "seriea",
    league: "Serie A",
    home: "Roma",
    away: "Como",
    time: "17:30",
    day: 1,
    market: "totals",
    pick: "Over 0.5",
    line: "0.5",
    sharpP: "0.948",
    sharpLabel: "Pinnacle + Betfair",
    bookieOdds: "1.06",
    featured: true,
    boardOrder: 31,
    slipOrder: 31,
  },
];

function toLeg(seed: Seed, now: Date): BoardLeg {
  return {
    id: seed.id,
    fixtureId: seed.fixtureId,
    leagueId: seed.leagueId,
    league: seed.league,
    home: seed.home,
    away: seed.away,
    kickoff: lagosKickoff(seed.day ?? 0, seed.time, now),
    market: seed.market,
    pick: seed.pick,
    line: seed.line ?? null,
    sharpP: seed.sharpP,
    sharpLabel: seed.sharpLabel,
    bookieOdds: seed.bookieOdds,
    featured: seed.featured !== false,
    example: true,
    boardOrder: seed.boardOrder,
    slipOrder: seed.slipOrder,
  };
}

export function exampleLegs(now = new Date()): BoardLeg[] {
  return [...SEEDS, ...EXTRAS].map((seed) => toLeg(seed, now));
}

export const EXAMPLE_INITIAL_SLIP = ["ex-arsenal-dc", "ex-burnley-ah", "ex-city-ou", "ex-newcastle-dc", "ex-villa-ou"];

export const EXAMPLE_CREDITS = { remaining: 312, budget: 500, updatedLabel: "07:00" };

function madeLegs(prefix: string, won: number, lost: number, pending: number): LogLeg[] {
  const legs: LogLeg[] = [];
  for (let i = 0; i < won; i += 1) {
    legs.push({ id: `${prefix}-w${i}`, pick: `Example leg ${i + 1}`, match: "Example match", market: "Example", odds: "1.15", result: "won" });
  }
  for (let i = 0; i < lost; i += 1) {
    legs.push({ id: `${prefix}-l${i}`, pick: `Example leg ${won + i + 1}`, match: "Example match", market: "Example", odds: "1.15", result: "lost" });
  }
  for (let i = 0; i < pending; i += 1) {
    legs.push({ id: `${prefix}-p${i}`, pick: `Example leg ${i + 1}`, match: "Example match", market: "Example", odds: "1.15", result: "pending" });
  }
  return legs;
}

/** EXAMPLE slip log. The totals are the design: +4.7%, ₦780, ₦16,500, 3 of 5, 30 of 33. */
export const EXAMPLE_SLIPS: LogSlip[] = [
  {
    id: "ex-slip-23",
    placedOn: "2026-11-23T12:00:00.000Z",
    bookmaker: "SportyBet",
    stake: "3000",
    odds: "2.74",
    status: "pending",
    example: true,
    negativeEv: false,
    legs: madeLegs("ex-slip-23", 0, 0, 7),
  },
  {
    id: "ex-slip-21",
    placedOn: "2026-11-21T12:00:00.000Z",
    bookmaker: "SportyBet",
    stake: "2000",
    odds: "2.31",
    status: "won",
    example: true,
    negativeEv: false,
    legs: madeLegs("ex-slip-21", 6, 0, 0),
  },
  {
    id: "ex-slip-20",
    placedOn: "2026-11-20T12:00:00.000Z",
    bookmaker: "Bet9ja",
    stake: "5000",
    odds: "4.05",
    status: "lost",
    example: true,
    negativeEv: true,
    legs: madeLegs("ex-slip-20", 9, 1, 0),
  },
  {
    id: "ex-slip-19",
    placedOn: "2026-11-19T12:00:00.000Z",
    bookmaker: "SportyBet",
    stake: "3000",
    odds: "1.62",
    status: "won",
    example: true,
    negativeEv: false,
    legs: madeLegs("ex-slip-19", 4, 0, 0),
  },
  {
    id: "ex-slip-18",
    placedOn: "2026-11-18T12:00:00.000Z",
    bookmaker: "Bet9ja",
    stake: "2500",
    odds: "3.10",
    status: "lost",
    example: true,
    negativeEv: true,
    legs: madeLegs("ex-slip-18", 6, 2, 0),
  },
  {
    id: "ex-slip-17",
    placedOn: "2026-11-17T12:00:00.000Z",
    bookmaker: "SportyBet",
    stake: "4000",
    odds: "1.95",
    status: "won",
    example: true,
    negativeEv: false,
    legs: madeLegs("ex-slip-17", 5, 0, 0),
  },
];
