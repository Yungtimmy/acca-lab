import { describe, expect, it } from "vitest";
import { isFightShare } from "@/lib/sportybet/combat-markets";
import { sameFighter } from "@/lib/sportybet/names";
import { fightCovers, fightPrices } from "./combat";
import { parsePinnacleMatches, pinnacleOddsUrl } from "./pinnacle";

/** Boxing bout sr:match:77400970, read from SportyBet on 5 Dec 2026. */
const MARKETS = [
  { id: "186", status: 0, outcomes: [
    { id: "4", desc: "Home", odds: "1.61", isActive: 1 },
    { id: "5", desc: "Away", odds: "2.23", isActive: 1 },
  ] },
  { id: "18", status: 0, specifier: "total=8.5", outcomes: [
    { id: "12", desc: "Over 8.5", odds: "1.66", isActive: 1 },
    { id: "13", desc: "Under 8.5", odds: "2.14", isActive: 1 },
  ] },
  { id: "18", status: 0, specifier: "total=9.5", outcomes: [
    { id: "12", desc: "Over 9.5", odds: "2.60", isActive: 1 },
    { id: "13", desc: "Under 9.5", odds: "1.48", isActive: 1 },
  ] },
  { id: "911", status: 0, specifier: null, outcomes: [
    { id: "74", desc: "Yes", odds: "1.80", isActive: 1 },
    { id: "76", desc: "No", odds: "1.91", isActive: 1 },
  ] },
];

const PINNACLE = {
  id: "abc",
  home: "Chris Gutierrez",
  away: "Cody Haddon",
  commence: "2026-12-05T18:00:00Z",
  odds: { home: "1.70", away: "2.10" },
  totals: [{ point: "8.5", over: "1.72", under: "2.05" }],
};

const PAYLOAD = [
  {
    id: "abc",
    sport_key: "boxing_boxing",
    commence_time: "2026-12-05T18:00:00Z",
    home_team: "Chris Gutierrez",
    away_team: "Cody Haddon",
    bookmakers: [
      {
        key: "pinnacle",
        markets: [
          { key: "h2h", outcomes: [{ name: "Chris Gutierrez", price: 1.7 }, { name: "Cody Haddon", price: 2.1 }] },
          {
            key: "totals",
            outcomes: [
              { name: "Over", point: 8.5, price: 1.72 },
              { name: "Under", point: 8.5, price: 2.05 },
            ],
          },
        ],
      },
    ],
  },
];

describe("boxing and MMA arb", () => {
  it("reads the fight winner and only the rounds line Pinnacle also quoted", () => {
    const prices = fightPrices(MARKETS, ["8.5"]);
    expect(prices.winner.home).toEqual({ odds: "1.61", marketId: "186", outcomeId: "4", specifier: null });
    expect(prices.winner.away?.outcomeId).toBe("5");
    expect(prices.totals.map((line) => line.point)).toEqual(["8.5"]);
    expect(prices.totals[0].over).toEqual({ odds: "1.66", marketId: "18", outcomeId: "12", specifier: "total=8.5" });
  });

  it("parses a two-way Pinnacle fight line and its rounds totals", () => {
    const rows = parsePinnacleMatches(PAYLOAD, { draw: false });
    expect(rows).toHaveLength(1);
    expect(rows[0].odds).toEqual({ home: "1.7", away: "2.1" });
    expect(rows[0].totals).toEqual([{ point: "8.5", over: "1.72", under: "2.05" }]);
  });

  it("lets share codes carry the fight winner and rounds ids", () => {
    expect(isFightShare("186", "4", null)).toBe(true);
    expect(isFightShare("186", "5", null)).toBe(true);
    expect(isFightShare("186", "4", "total=8.5")).toBe(false);
    expect(isFightShare("18", "12", "total=8.5")).toBe(true);
    expect(isFightShare("18", "13", null)).toBe(false);
    expect(isFightShare("219", "4", null)).toBe(false);
  });

  it("matches \"Last, First\" against \"First Last\"", () => {
    expect(sameFighter("Gutierrez, Chris", "Chris Gutierrez")).toBe(true);
    expect(sameFighter("O Toole, Thomas", "Thomas O'Toole")).toBe(true);
    expect(sameFighter("Moreira Junior, Roque Conceicao", "Roque Conceicao Moreira Junior")).toBe(true);
    expect(sameFighter("Gutierrez, Chris", "Cody Haddon")).toBe(false);
    expect(sameFighter("Silva, Anderson", "Silva, Antonio")).toBe(false);
  });

  it("asks The Odds API for the winner and rounds markets on the MMA key", () => {
    const url = pinnacleOddsUrl("mma_mixed_martial_arts", "key", "h2h,totals");
    expect(url).toContain("mma_mixed_martial_arts");
    expect(url).toContain("markets=h2h%2Ctotals");
    expect(url).toContain("bookmakers=pinnacle");
  });

  it("covers the fight winner and the rounds line at the better price on each side", () => {
    const covers = fightCovers(fightPrices(MARKETS, ["8.5"]), PINNACLE);
    expect(covers.map((cover) => cover.key)).toEqual(["winner", "total-8.5"]);
    expect(covers[0].label).toBe("Fight winner, best price across both books");
    expect(covers[0].legs.map((leg) => [leg.book, leg.pick, leg.odds])).toEqual([
      ["Pinnacle", "Home", "1.70"],
      ["SportyBet", "Away", "2.23"],
    ]);
    expect(covers[1].label).toContain("8.5 rounds");
    expect(covers[1].legs.map((leg) => [leg.book, leg.pick, leg.odds, leg.specifier ?? null])).toEqual([
      ["Pinnacle", "Over 8.5 rounds", "1.72", null],
      ["SportyBet", "Under 8.5 rounds", "2.14", "total=8.5"],
    ]);
  });
});
