import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/math/decimal";
import { optimizeSlip, type OptimizeMatch } from "./optimize";

function match(matchId: string, side: "1X" | "12" | "X2", sharpP: string, odds: string, extra: OptimizeMatch["outcomes"] = []): OptimizeMatch {
  return { matchId, outcomes: [{ side, sharpP, odds }, ...extra] };
}

describe("optimizeSlip", () => {
  const board: OptimizeMatch[] = [
    match("a", "1X", "0.72", "2.00"),
    match("b", "1X", "0.70", "2.10"),
    match("c", "1X", "0.65", "2.40"),
    match("d", "1X", "0.80", "1.20"),
    match("e", "1X", "0.55", "3.00"),
  ];

  it("meets the target inside the 10% band and keeps one leg per match", () => {
    const result = optimizeSlip(board, { targetOdds: "10", maxLegs: 3 });
    expect(result.targetMet).toBe(true);
    expect(result.withinBand).toBe(true);
    expect(result.legs.map((leg) => leg.matchId).sort()).toEqual(["a", "b", "c"]);
    expect(new Set(result.legs.map((leg) => leg.matchId)).size).toBe(result.legs.length);
    expect(new Decimal(result.combinedOdds!).gte("10")).toBe(true);
    expect(new Decimal(result.combinedOdds!).lte("11")).toBe(true);
    expect(result.combinedOdds).toBe("10.080000");
    expect(result.hitChance).toBe("0.327600");
  });

  it("stops at max legs when that cannot reach the target", () => {
    const result = optimizeSlip(board, { targetOdds: "10", maxLegs: 2 });
    expect(result.legs.length).toBeLessThanOrEqual(2);
    expect(result.legs.length).toBeGreaterThan(0);
    expect(result.targetMet).toBe(false);
    expect(new Set(result.legs.map((leg) => leg.matchId)).size).toBe(result.legs.length);
  });

  it("picks the best-value Double Chance side, one per match", () => {
    const result = optimizeSlip(
      [
        {
          matchId: "a",
          outcomes: [
            { side: "1X", sharpP: "0.90", odds: "1.05" },
            { side: "12", sharpP: "0.40", odds: "3.00" },
            { side: "X2", sharpP: "0.50", odds: "1.50" },
          ],
        },
        match("b", "1X", "0.62", "2.50"),
        match("c", "X2", "0.58", "2.20"),
      ],
      { targetOdds: "10", maxLegs: 3 },
    );
    const fromA = result.legs.filter((leg) => leg.matchId === "a");
    expect(fromA).toHaveLength(1);
    expect(fromA[0].side).toBe("12");
    expect(new Set(result.legs.map((leg) => leg.matchId)).size).toBe(result.legs.length);
  });
});
