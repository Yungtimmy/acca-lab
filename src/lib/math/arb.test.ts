import { describe, expect, it } from "vitest";
import { Decimal } from "./decimal";
import { clearsArbMinimum, MAX_ARB_BOOK_PCT, MIN_ARB_MARGIN, nearestGap, quoteArb } from "./arb";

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
    // Pays 3.73%, which is under the 5% minimum, so it is not listed as an arb.
    expect(quote.arb).toBe(false);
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
    // (1 / 0.941891) − 1 = 6.17%, above the 5% minimum.
    expect(Number(quote.margin.mul(100).toFixed(2))).toBeCloseTo(6.17, 2);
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

  it("names the one price that would take a losing cover above 5%", () => {
    const hint = nearestGap([
      { book: "SportyBet", pick: "Home", odds: "1.85" },
      { book: "Pinnacle", pick: "Away", odds: "1.95" },
    ]);
    expect(hint).not.toBeNull();
    // 1/1.95 is held, so home may take 1/1.05 − 0.512821 = 0.439560, i.e. 2.275, rounded up to 2.28.
    expect(hint?.pick).toBe("Home");
    expect(hint?.book).toBe("SportyBet");
    expect(hint?.needed).toBe("2.28");
    expect(Number(hint?.movePct.mul(100).toFixed(2))).toBeCloseTo(23.24, 2);
    const fixed = quoteArb(
      [
        { book: "SportyBet", pick: "Home", odds: hint!.needed },
        { book: "Pinnacle", pick: "Away", odds: "1.95" },
      ],
      "1000",
    );
    expect(fixed.arb).toBe(true);
  });

  it("names a price for a cover that pays but stays under 5%", () => {
    const hint = nearestGap([
      { book: "SportyBet", pick: "Home", odds: "2.10" },
      { book: "Pinnacle", pick: "Away", odds: "2.05" },
    ]);
    expect(hint).not.toBeNull();
    expect(Number(hint!.needed)).toBeGreaterThan(2.1);
  });

  it("has no nearest gap to name once the cover clears 5%, or when no one price could fix it", () => {
    expect(
      nearestGap([
        { book: "SportyBet", pick: "Home", odds: "2.20" },
        { book: "Pinnacle", pick: "Away", odds: "2.20" },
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

  it("only counts a cover as an arb when the profit is strictly above 5%", () => {
    expect(MIN_ARB_MARGIN.toString()).toBe("0.05");
    expect(Number(MAX_ARB_BOOK_PCT.toFixed(6))).toBeCloseTo(0.952381, 6);
    // 2.10 both ways: book 95.24%, profit exactly 5%. Not above 5%.
    const edge = quoteArb(
      [
        { book: "a", pick: "A", odds: "2.10" },
        { book: "b", pick: "B", odds: "2.10" },
      ],
      "10000",
    );
    expect(Number(edge.margin.toFixed(6))).toBeCloseTo(0.05, 6);
    expect(edge.arb).toBe(false);
    // 2.11 both ways: profit 5.5%.
    const above = quoteArb(
      [
        { book: "a", pick: "A", odds: "2.11" },
        { book: "b", pick: "B", odds: "2.11" },
      ],
      "10000",
    );
    expect(Number(above.margin.mul(100).toFixed(2))).toBeCloseTo(5.5, 2);
    expect(above.arb).toBe(true);
    // A thin positive cover (about 1%) pays but is not an arb here.
    const thin = quoteArb(
      [
        { book: "a", pick: "A", odds: "2.02" },
        { book: "b", pick: "B", odds: "2.02" },
      ],
      "10000",
    );
    expect(thin.margin.gt(0)).toBe(true);
    expect(thin.arb).toBe(false);
    expect(clearsArbMinimum("0.0501")).toBe(true);
    expect(clearsArbMinimum(new Decimal("0.05"))).toBe(false);
  });

  it("uses the true guaranteed return, 1 / sum(1/odds) − 1, not 1 − sum(1/odds)", () => {
    const quote = quoteArb(
      [
        { book: "a", pick: "A", odds: "2.20" },
        { book: "b", pick: "B", odds: "2.20" },
      ],
      "1000",
    );
    // Book 90.91%: 1 − book would say 9.09%, the stake actually returns 1100 on 1000, i.e. 10%.
    expect(Number(quote.margin.toFixed(6))).toBeCloseTo(0.1, 6);
    expect(Number(quote.legs[0].returns.toFixed(2))).toBeCloseTo(1100, 2);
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
