import { describe, expect, it } from "vitest";
import { bestPriceCover, doubleChanceCovers } from "./covers";

describe("bestPriceCover", () => {
  it("takes the better price on each side", () => {
    const cover = bestPriceCover([
      { book: "SportyBet", sheet: { home: { odds: "2.30", marketId: "1", outcomeId: "1" }, draw: { odds: "3.10", marketId: "1", outcomeId: "2" }, away: { odds: "3.60", marketId: "1", outcomeId: "3" } } },
      { book: "Pinnacle", sheet: { home: { odds: "2.10" }, draw: { odds: "3.55" }, away: { odds: "3.90" } } },
    ]);
    expect(cover?.legs.map((leg) => leg.book)).toEqual(["SportyBet", "Pinnacle", "Pinnacle"]);
    expect(cover?.legs.map((leg) => leg.odds)).toEqual(["2.30", "3.55", "3.90"]);
    expect(cover?.legs[0].outcomeId).toBe("1");
    expect(cover?.legs[1].outcomeId).toBeUndefined();
  });

  it("returns null when no book prices one of the outcomes", () => {
    const cover = bestPriceCover([
      { book: "SportyBet", sheet: { home: { odds: "2.30" }, away: { odds: "3.60" } } },
      { book: "Pinnacle", sheet: { home: { odds: "2.10" }, away: { odds: "3.90" } } },
    ]);
    expect(cover).toBeNull();
  });
});

describe("doubleChanceCovers", () => {
  it("pairs each SportyBet double chance with the Pinnacle side it loses to", () => {
    const covers = doubleChanceCovers(
      {
        "1X": { odds: "1.35", marketId: "10", outcomeId: "9" },
        X2: { odds: "1.52", marketId: "10", outcomeId: "11" },
        "12": { odds: "1.40", marketId: "10", outcomeId: "10" },
      },
      { home: { odds: "3.40" }, draw: { odds: "3.80" }, away: { odds: "2.60" } },
    );
    expect(covers).toHaveLength(3);
    expect(covers[0].legs).toEqual([
      { book: "SportyBet", pick: "Home or draw", odds: "1.35", marketId: "10", outcomeId: "9" },
      { book: "Pinnacle", pick: "Away", odds: "2.60" },
    ]);
    expect(covers[1].legs[1].pick).toBe("Home");
    expect(covers[2].legs[1].pick).toBe("Draw");
  });

  it("skips a side Pinnacle does not price", () => {
    const covers = doubleChanceCovers({ "1X": { odds: "1.35", marketId: "10", outcomeId: "9" } }, { home: { odds: "3.40" } });
    expect(covers).toHaveLength(0);
  });
});
