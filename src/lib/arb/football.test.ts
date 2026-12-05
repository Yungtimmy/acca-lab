import { describe, expect, it } from "vitest";
import { footballCovers, footballPrices } from "./football";
import type { PinnacleMatch } from "./pinnacle";

const MARKETS = [
  { id: "1", status: 0, outcomes: [
    { id: "1", desc: "Home", odds: "2.10", isActive: 1 },
    { id: "2", desc: "Draw", odds: "3.40", isActive: 1 },
    { id: "3", desc: "Away", odds: "3.60", isActive: 1 },
  ] },
  { id: "10", status: 0, outcomes: [
    { id: "9", desc: "Home or draw", odds: "1.28", isActive: 1 },
    { id: "10", desc: "Home or away", odds: "1.32", isActive: 1 },
    { id: "11", desc: "Draw or away", odds: "1.75", isActive: 1 },
  ] },
  { id: "18", status: 0, specifier: "total=2.5", outcomes: [
    { id: "12", desc: "Over 2.5", odds: "1.95", isActive: 1 },
    { id: "13", desc: "Under 2.5", odds: "1.90", isActive: 1 },
  ] },
  { id: "18", status: 0, specifier: "total=3.5", outcomes: [
    { id: "12", desc: "Over 3.5", odds: "2.60", isActive: 1 },
    { id: "13", desc: "Under 3.5", odds: "1.48", isActive: 1 },
  ] },
];

const PINNACLE: PinnacleMatch = {
  id: "abc",
  home: "Arsenal",
  away: "Chelsea",
  commence: "2026-12-05T17:30:00Z",
  odds: { home: "2.00", draw: "3.60", away: "3.80" },
  totals: [{ point: "2.5", over: "2.00", under: "1.90" }],
};

describe("football arb", () => {
  it("reads the result, the double chances and every goal line SportyBet lists", () => {
    const prices = footballPrices(MARKETS);
    expect(prices.result.home).toEqual({ odds: "2.10", marketId: "1", outcomeId: "1" });
    expect(prices.result.draw?.odds).toBe("3.40");
    expect(prices.result.away?.outcomeId).toBe("3");
    expect(prices.dc["1X"]?.outcomeId).toBe("9");
    expect(prices.dc["12"]?.outcomeId).toBe("10");
    expect(prices.dc.X2?.outcomeId).toBe("11");
    expect(prices.totals.map((line) => line.point)).toEqual(["2.5", "3.5"]);
    expect(prices.totals[0].over).toEqual({ odds: "1.95", marketId: "18", outcomeId: "12", specifier: "total=2.5" });
  });

  it("covers the result, the double chances and only the goal lines Pinnacle also quoted", () => {
    const covers = footballCovers(footballPrices(MARKETS), PINNACLE);
    expect(covers.map((cover) => cover.key)).toEqual(["1x2", "dc-1X", "dc-X2", "dc-12", "total-2.5"]);
    expect(covers[0].legs.map((leg) => [leg.book, leg.pick, leg.odds])).toEqual([
      ["SportyBet", "Home", "2.10"],
      ["Pinnacle", "Draw", "3.60"],
      ["Pinnacle", "Away", "3.80"],
    ]);
    const total = covers[4];
    expect(total.label).toBe("Over and under 2.5 goals, best price across both books");
    expect(total.legs.map((leg) => [leg.book, leg.pick, leg.odds, leg.specifier ?? null])).toEqual([
      ["Pinnacle", "Over 2.5 goals", "2.00", null],
      ["SportyBet", "Under 2.5 goals", "1.90", "total=2.5"],
    ]);
  });

  it("keeps the SportyBet ids on a goal line so the leg can be booked", () => {
    const covers = footballCovers(footballPrices(MARKETS), PINNACLE);
    const under = covers[4].legs.find((leg) => leg.book === "SportyBet");
    expect(under).toMatchObject({ marketId: "18", outcomeId: "13", specifier: "total=2.5" });
  });
});
