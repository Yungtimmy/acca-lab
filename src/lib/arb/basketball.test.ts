import { describe, expect, it } from "vitest";
import { isBasketballShare } from "@/lib/sportybet/basketball-markets";
import { basketballCovers, basketballPrices } from "./basketball";
import { parsePinnacleMatches, pinnacleOddsUrl } from "./pinnacle";

const MARKETS = [
  { id: "219", status: 0, outcomes: [
    { id: "4", desc: "Home", odds: "2.10", isActive: 1 },
    { id: "5", desc: "Away", odds: "1.80", isActive: 1 },
  ] },
  { id: "225", status: 0, specifier: "total=218.5", outcomes: [
    { id: "12", desc: "Over 218.5", odds: "1.95", isActive: 1 },
    { id: "13", desc: "Under 218.5", odds: "2.00", isActive: 1 },
  ] },
  { id: "225", status: 0, specifier: "total=230.5", outcomes: [
    { id: "12", desc: "Over 230.5", odds: "1.50", isActive: 1 },
    { id: "13", desc: "Under 230.5", odds: "2.50", isActive: 1 },
  ] },
];

const PINNACLE = {
  id: "abc",
  home: "Boston Celtics",
  away: "Los Angeles Lakers",
  commence: "2026-12-05T01:00:00Z",
  odds: { home: "2.20", away: "1.70" },
  totals: [{ point: "218.5", over: "1.90", under: "2.10" }],
};

const PAYLOAD = [
  {
    id: "abc",
    sport_key: "basketball_nba",
    commence_time: "2026-12-05T01:00:00Z",
    home_team: "Boston Celtics",
    away_team: "Los Angeles Lakers",
    bookmakers: [
      {
        key: "pinnacle",
        markets: [
          { key: "h2h", outcomes: [{ name: "Boston Celtics", price: 2.2 }, { name: "Los Angeles Lakers", price: 1.7 }] },
          {
            key: "totals",
            outcomes: [
              { name: "Over", point: 218.5, price: 1.9 },
              { name: "Under", point: 218.5, price: 2.1 },
              { name: "Over", point: 230.5, price: 2.3 },
            ],
          },
        ],
      },
    ],
  },
];

describe("basketball arb", () => {
  it("reads the winner and only the total lines Pinnacle also quoted", () => {
    const prices = basketballPrices(MARKETS, ["218.5"]);
    expect(prices.winner.home).toEqual({ odds: "2.10", marketId: "219", outcomeId: "4", specifier: null });
    expect(prices.winner.away?.outcomeId).toBe("5");
    expect(prices.totals.map((line) => line.point)).toEqual(["218.5"]);
    expect(prices.totals[0].over).toEqual({ odds: "1.95", marketId: "225", outcomeId: "12", specifier: "total=218.5" });
  });

  it("parses a two-way Pinnacle moneyline and its totals without needing a draw", () => {
    const rows = parsePinnacleMatches(PAYLOAD, { draw: false });
    expect(rows).toHaveLength(1);
    expect(rows[0].odds).toEqual({ home: "2.2", away: "1.7" });
    expect(rows[0].totals).toEqual([{ point: "218.5", over: "1.9", under: "2.1" }]);
    expect(parsePinnacleMatches(PAYLOAD)).toHaveLength(0);
  });

  it("lets share codes carry the basketball winner and total ids", () => {
    expect(isBasketballShare("219", "4", null)).toBe(true);
    expect(isBasketballShare("219", "5", null)).toBe(true);
    expect(isBasketballShare("225", "12", "total=218.5")).toBe(true);
    expect(isBasketballShare("225", "13", "total=218.5")).toBe(true);
    expect(isBasketballShare("225", "12", null)).toBe(false);
    expect(isBasketballShare("219", "1", null)).toBe(false);
    expect(isBasketballShare("16", "1714", "hcp=-1")).toBe(false);
  });

  it("asks The Odds API for both markets", () => {
    const url = pinnacleOddsUrl("basketball_nba", "key", "h2h,totals");
    expect(url).toContain("markets=h2h%2Ctotals");
    expect(url).toContain("bookmakers=pinnacle");
  });

  it("covers the winner and the total at the better price on each side", () => {
    const covers = basketballCovers(basketballPrices(MARKETS, ["218.5"]), PINNACLE);
    expect(covers.map((cover) => cover.key)).toEqual(["winner", "total-218.5"]);
    const winner = covers[0].legs.map((leg) => [leg.book, leg.pick, leg.odds]);
    expect(winner).toEqual([
      ["Pinnacle", "Home", "2.20"],
      ["SportyBet", "Away", "1.80"],
    ]);
    const total = covers[1].legs.map((leg) => [leg.book, leg.pick, leg.odds, leg.specifier ?? null]);
    expect(total).toEqual([
      ["SportyBet", "Over 218.5", "1.95", "total=218.5"],
      ["Pinnacle", "Under 218.5", "2.10", null],
    ]);
  });
});
