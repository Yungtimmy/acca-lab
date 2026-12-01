import { describe, expect, it } from "vitest";
import { isAllowedShare, legsFromEvent } from "./markets";

const SAMPLE = [
  { id: "10", status: 0, specifier: null, desc: "Double Chance", outcomes: [
    { id: "9", desc: "Home or Draw", odds: "1.65", isActive: 1 },
    { id: "10", desc: "Home or Away", odds: "1.28", isActive: 1 },
    { id: "11", desc: "Draw or Away", odds: "1.32", isActive: 1 },
  ]},
  { id: "18", status: 0, specifier: "total=2.5", desc: "Over/Under", outcomes: [
    { id: "12", desc: "Over 2.5", odds: "1.72", isActive: 1 },
    { id: "13", desc: "Under 2.5", odds: "2.10", isActive: 1 },
  ]},
  { id: "18", status: 0, specifier: "total=0.5", desc: "Over/Under", outcomes: [
    { id: "12", desc: "Over 0.5", odds: "1.04", isActive: 1 },
  ]},
  { id: "166", status: 0, specifier: "total=10.5", desc: "Corners - Over/Under", outcomes: [
    { id: "12", desc: "Over 10.5", odds: "1.88", isActive: 1 },
    { id: "13", desc: "Under 10.5", odds: "1.83", isActive: 0 },
  ]},
  { id: "11", status: 0, specifier: null, desc: "Draw No Bet", outcomes: [
    { id: "4", desc: "Home", odds: "2.40", isActive: 1 },
  ]},
];

describe("SportyBet market mapping", () => {
  it("reads double chance, a chosen total, and corners from the event payload", () => {
    const legs = legsFromEvent(SAMPLE, ["dc", "ou", "corners_ou"], { ou: ["2.5"] });
    expect(legs.map((leg) => [leg.marketId, leg.specifier, leg.outcomeId, leg.odds])).toEqual([
      ["10", null, "9", "1.65"],
      ["10", null, "10", "1.28"],
      ["10", null, "11", "1.32"],
      ["18", "total=2.5", "12", "1.72"],
      ["18", "total=2.5", "13", "2.10"],
      ["166", "total=10.5", "12", "1.88"],
    ]);
    expect(legs.find((leg) => leg.marketId === "18")?.impliedP).toBe((1 / 1.72).toFixed(6));
  });

  it("reads cards, corner handicap, and exact goals from the ids on the event", () => {
    const legs = legsFromEvent(
      [
        { id: "139", status: 0, specifier: "total=3.5", outcomes: [{ id: "12", desc: "Over 3.5", odds: "1.80", isActive: 1 }] },
        { id: "165", status: 0, specifier: "hcp=-1.5", outcomes: [{ id: "1714", desc: "Home (-1.5)", odds: "1.90", isActive: 1 }] },
        { id: "21", status: 0, specifier: "variant=sr:exact_goals:6+", outcomes: [{ id: "sr:exact_goals:6+:70", desc: "2", odds: "3.40", isActive: 1 }] },
      ],
      ["cards", "corner_hcp", "exact"],
    );
    expect(legs.map((leg) => leg.marketId)).toEqual(["139", "165", "21"]);
    expect(legs[2].outcomeId).toBe("sr:exact_goals:6+:70");
  });

  it("only allows share ids that the event catalogue uses", () => {
    expect(isAllowedShare("10", "9", null)).toBe(true);
    expect(isAllowedShare("18", "12", "total=2.5")).toBe(true);
    expect(isAllowedShare("166", "12", "total=10.5")).toBe(true);
    expect(isAllowedShare("18", "12", null)).toBe(false);
    expect(isAllowedShare("99", "1", null)).toBe(false);
  });
});
