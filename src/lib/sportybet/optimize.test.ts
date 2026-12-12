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

  it("uses the fewest legs that clear the target", () => {
    const result = optimizeSlip(
      [
        match("long-a", "1X", "0.40", "4.00"),
        match("long-b", "1X", "0.55", "2.50"),
        match("short-a", "1X", "0.70", "2.16"),
        match("short-b", "1X", "0.70", "2.16"),
        match("short-c", "1X", "0.70", "2.16"),
      ],
      { targetOdds: "10", maxLegs: 6 },
    );
    expect(result.targetMet).toBe(true);
    expect(result.legs).toHaveLength(2);
    expect(result.legs.map((leg) => leg.matchId).sort()).toEqual(["long-a", "long-b"]);
  });

  it("keeps at most two legs from one league", () => {
    const tagged = (id: string, leagueId: string): OptimizeMatch => ({
      matchId: id,
      outcomes: [{ side: "1X", sharpP: "0.70", odds: "2.20", leagueId }],
    });
    const result = optimizeSlip(
      [tagged("c1", "championship"), tagged("c2", "championship"), tagged("c3", "championship"), tagged("e1", "epl")],
      { targetOdds: "10", maxLegs: 6 },
    );
    const championship = result.legs.filter((leg) => leg.matchId.startsWith("c"));
    expect(championship.length).toBeLessThanOrEqual(2);
    expect(result.legs.some((leg) => leg.matchId === "e1")).toBe(true);
  });

  it("has no max legs by default and keeps adding games until the target is met", () => {
    // Each game is 1.40, so a target of 10 needs 7 legs (1.40^7 = 10.54). The old default cap of 6 stopped at 7.53.
    const games = Array.from({ length: 10 }, (_, index): OptimizeMatch => ({
      matchId: `g${index}`,
      outcomes: [{ side: "1X", sharpP: "0.75", odds: "1.40", leagueId: `l${index}` }],
    }));
    const result = optimizeSlip(games, { targetOdds: "10" });
    expect(result.targetMet).toBe(true);
    expect(result.legs).toHaveLength(7);
    expect(new Decimal(result.combinedOdds!).gte("10")).toBe(true);
    expect(new Set(result.legs.map((leg) => leg.matchId)).size).toBe(7);
  });

  it("does not stop at one game when more eligible games exist", () => {
    const games = Array.from({ length: 12 }, (_, index): OptimizeMatch => ({
      matchId: `m${index}`,
      outcomes: [{ side: "1X", sharpP: "0.72", odds: "1.45", leagueId: `l${index % 6}` }],
    }));
    const result = optimizeSlip(games, { targetOdds: "20", maxLegs: null });
    expect(result.legs.length).toBeGreaterThan(1);
    expect(result.targetMet).toBe(true);
  });

  it("returns every usable game when the target is out of reach, not one", () => {
    const games = Array.from({ length: 5 }, (_, index): OptimizeMatch => ({
      matchId: `s${index}`,
      outcomes: [{ side: "1X", sharpP: "0.75", odds: "1.30", leagueId: `l${index}` }],
    }));
    const result = optimizeSlip(games, { targetOdds: "50" });
    expect(result.targetMet).toBe(false);
    expect(result.legs).toHaveLength(5);
  });

  it("searches a full 20-match pool with no leg cap quickly", () => {
    const games = Array.from({ length: 30 }, (_, index): OptimizeMatch => ({
      matchId: `p${index}`,
      outcomes: [{ side: "1X", sharpP: "0.74", odds: (1.3 + (index % 7) * 0.05).toFixed(2), leagueId: `l${index % 9}` }],
    }));
    const started = performance.now();
    const result = optimizeSlip(games, { targetOdds: "100" });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.targetMet).toBe(true);
    expect(result.legs.length).toBeGreaterThan(6);
  });
});
