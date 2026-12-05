import { describe, expect, it } from "vitest";
import { nearestGap, quoteArb } from "./arb";

describe("quoteArb", () => {
  it("splits a two-way cover so both outcomes return the same", () => {
    const quote = quoteArb(
      [
        { book: "SportyBet", pick: "Home", odds: "2.10" },
        { book: "Pinnacle", pick: "Away", odds: "2.05" },
      ],
      "1000",
    );
    expect(Number(quote.bookPct.toFixed(6))).toBeCloseTo(0.963995, 6);
    expect(Number(quote.margin.mul(100).toFixed(2))).toBeCloseTo(3.73, 2);
    expect(quote.arb).toBe(true);
    expect(Number(quote.legs[0].stake.toFixed(2))).toBeCloseTo(493.98, 2);
    expect(Number(quote.legs[1].stake.toFixed(2))).toBeCloseTo(506.02, 2);
    expect(Number(quote.legs[0].returns.toFixed(2))).toBeCloseTo(1037.35, 2);
    expect(Number(quote.legs[1].returns.toFixed(2))).toBeCloseTo(1037.35, 2);
    expect(Math.abs(quote.legs[0].returns.minus(quote.legs[1].returns).toNumber())).toBeLessThan(0.02);
  });

  it("prices a three-way 1X2 cover with the draw included", () => {
    const quote = quoteArb(
      [
        { book: "SportyBet", pick: "Home", odds: "3.40" },
        { book: "Pinnacle", pick: "Draw", odds: "3.80" },
        { book: "SportyBet", pick: "Away", odds: "2.60" },
      ],
      "30000",
    );
    expect(Number(quote.bookPct.toFixed(6))).toBeCloseTo(0.941891, 6);
    expect(quote.arb).toBe(true);
    const paid = quote.legs.map((leg) => Number(leg.returns.toFixed(2)));
    expect(paid[0]).toBeCloseTo(paid[1], 1);
    expect(paid[1]).toBeCloseTo(paid[2], 1);
    expect(Number(quote.legs.reduce((sum, leg) => sum + Number(leg.stake), 0).toFixed(2))).toBeCloseTo(30000, 2);
  });

  it("reports no gap when the prices add up to more than 100%", () => {
    const quote = quoteArb(
      [
        { book: "SportyBet", pick: "Home", odds: "1.85" },
        { book: "Pinnacle", pick: "Away", odds: "1.95" },
      ],
      "10000",
    );
    expect(quote.arb).toBe(false);
    expect(quote.margin.isNeg()).toBe(true);
    expect(Number(quote.bookPct.mul(100).toFixed(2))).toBeCloseTo(105.34, 2);
    expect(Number(quote.margin.mul(100).toFixed(2))).toBeCloseTo(-5.07, 2);
  });

  it("names the one price that would turn a losing cover into a gap", () => {
    const hint = nearestGap([
      { book: "SportyBet", pick: "Home", odds: "1.85" },
      { book: "Pinnacle", pick: "Away", odds: "1.95" },
    ]);
    expect(hint).not.toBeNull();
    // 1/1.95 is held, so home may take 1 − 0.512821 = 0.487179, i.e. 2.052632.
    expect(hint?.pick).toBe("Home");
    expect(hint?.book).toBe("SportyBet");
    expect(hint?.needed).toBe("2.06");
    expect(Number(hint?.movePct.mul(100).toFixed(2))).toBeCloseTo(10.95, 2);
  });

  it("has no nearest gap to name once the cover already pays, or when no one price could fix it", () => {
    expect(
      nearestGap([
        { book: "SportyBet", pick: "Home", odds: "2.10" },
        { book: "Pinnacle", pick: "Away", odds: "2.05" },
      ]),
    ).toBeNull();
    // Each way reads 50%, so the other two legs already add up to 100%.
    expect(
      nearestGap([
        { book: "a", pick: "A", odds: "2.00" },
        { book: "b", pick: "B", odds: "2.00" },
        { book: "c", pick: "C", odds: "2.00" },
      ]),
    ).toBeNull();
  });

  it("refuses a price of 1 or less and a bankroll of zero", () => {
    expect(() => quoteArb([{ book: "a", pick: "A", odds: "1" }, { book: "b", pick: "B", odds: "2" }], "100")).toThrow();
    expect(() => quoteArb([{ book: "a", pick: "A", odds: "2" }], "100")).toThrow();
    expect(() =>
      quoteArb(
        [
          { book: "a", pick: "A", odds: "2" },
          { book: "b", pick: "B", odds: "2" },
        ],
        "0",
      ),
    ).toThrow();
  });
});
