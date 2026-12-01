import { describe, expect, it } from "vitest";
import { priceAcca, naiveHitRate } from "./acca";
import { consensusProbabilities, deriveDoubleChance, devigMultiplicative, devigPower, exchangeMidOdds } from "./devig";
import { Decimal } from "./decimal";
import { edgePoints, formatNgn, formatOdds, formatPct, formatPoints, formatSignedNgn, formatWholeNairaInput, wholeNairaDigits } from "./format";
import { kellyFraction, suggestedStake } from "./kelly";
import { payout, profit, timesIn } from "./money";
import { impliedProbability, parseOdds, toAmerican, toFractional } from "./odds";

const tenAt115 = Array.from({ length: 10 }, (_, index) => ({
  id: `leg-${index}`,
  fixtureId: `fx-${index}`,
  odds: "1.15",
  modelP: "0.85",
}));

describe("odds formats", () => {
  it("converts 1.15 the way build.py does", () => {
    expect(formatOdds("1.15")).toBe("1.15");
    expect(toFractional("1.15")).toBe("3/20");
    expect(toAmerican("1.15")).toBe("−667");
    expect(formatPct(impliedProbability("1.15"), 2)).toBe("86.96%");
  });

  it("round-trips fractional and American prices back to two decimals", () => {
    expect(formatOdds(parseOdds("3/20", "fractional")!)).toBe("1.15");
    expect(formatOdds(parseOdds("−667", "american")!)).toBe("1.15");
    expect(formatOdds(parseOdds("-110", "american")!)).toBe("1.91");
    expect(toAmerican("2.50")).toBe("+150");
    expect(formatOdds(parseOdds("+150", "american")!)).toBe("2.50");
    expect(toFractional("2.50")).toBe("3/2");
    expect(toFractional("1.50")).toBe("1/2");
  });
});

describe("the 10 × 1.15 design example", () => {
  const legs = tenAt115.map((leg) => ({ ...leg, modelP: null }));
  const ticket = priceAcca(legs);

  it("combines to 4.05x, pays ₦20,228 on ₦5,000, and breaks even at 24.7%", () => {
    expect(formatOdds(ticket.combinedOdds!)).toBe("4.05");
    expect(formatNgn(payout("5000", ticket.combinedOdds!))).toBe("₦20,228");
    expect(formatNgn(profit("5000", ticket.combinedOdds!, true))).toBe("₦15,228");
    expect(formatPct(ticket.breakEvenP!, 1)).toBe("24.7%");
    expect(timesIn(ticket.combinedOdds!)).toBe("4");
    expect(formatPct(ticket.impliedHitRate!, 1)).toBe("24.7%");
  });

  it("is about −20.4% EV when every leg is an honest 85%", () => {
    const honest = priceAcca(tenAt115);
    expect(formatPct(honest.modelHitRate!, 1)).toBe("19.7%");
    expect(formatPoints(honest.expectedReturn!.mul(100))).toBe("−20.4");
    expect(honest.negativeEv).toBe(true);
    expect(
      suggestedStake({
        modelP: honest.modelHitRate,
        decimalOdds: honest.combinedOdds,
        bankroll: "50000",
        split: "quarter",
        expectedReturn: honest.expectedReturn,
      }).eq(0),
    ).toBe(true);
  });
});

describe("de-vig", () => {
  it("removes a symmetric two-way margin", () => {
    const [left, right] = devigMultiplicative(["1.80", "1.80"]);
    expect(left.toFixed(4)).toBe("0.5000");
    expect(right.toFixed(4)).toBe("0.5000");
  });

  it("power de-vig also sums to one and agrees on a symmetric book", () => {
    const fair = devigPower(["1.80", "1.80"]);
    expect(fair[0].toFixed(4)).toBe("0.5000");
    const three = devigPower(["2.50", "3.40", "2.90"]);
    const sum = three.reduce((total, p) => total.plus(p), new Decimal(0));
    expect(sum.toFixed(6)).toBe("1.000000");
  });

  it("removes a three-way margin in proportion", () => {
    const fair = devigMultiplicative(["2.50", "3.40", "2.90"]);
    const sum = fair.reduce((total, p) => total.plus(p), new Decimal(0));
    expect(sum.toFixed(8)).toBe("1.00000000");
    const implied = ["2.50", "3.40", "2.90"].map((odds) => new Decimal(1).div(odds));
    const overround = implied.reduce((total, q) => total.plus(q), new Decimal(0));
    expect(fair[0].toFixed(8)).toBe(implied[0].div(overround).toFixed(8));
  });

  it("averages two sharp books and can derive double chance from 1X2", () => {
    const pinnacle = devigMultiplicative(["1.50", "4.20", "6.50"]);
    const betfair = devigMultiplicative(["1.52", "4.10", "6.40"]);
    const agreed = consensusProbabilities([pinnacle, betfair]);
    expect(agreed[0].toFixed(6)).toBe(pinnacle[0].plus(betfair[0]).div(2).toFixed(6));
    const dc = deriveDoubleChance(agreed[0], agreed[1], agreed[2]);
    expect(dc.homeOrDraw.toFixed(6)).toBe(agreed[0].plus(agreed[1]).toFixed(6));
  });

  it("prices a Betfair back/lay mid before the margin comes off", () => {
    const mid = exchangeMidOdds("1.90", "1.92");
    const expected = new Decimal(1).div(new Decimal(1).div("1.90").plus(new Decimal(1).div("1.92")).div(2));
    expect(mid.toFixed(6)).toBe(expected.toFixed(6));
  });
});

describe("slip builder maths from the design", () => {
  const positive = [
    { id: "arsenal", fixtureId: "arsenal", odds: "1.08", modelP: "0.941" },
    { id: "burnley", fixtureId: "burnley", odds: "1.05", modelP: "0.955" },
    { id: "city", fixtureId: "city", odds: "1.18", modelP: "0.862" },
    { id: "newcastle", fixtureId: "newcastle", odds: "1.12", modelP: "0.910" },
    { id: "villa", fixtureId: "villa", odds: "1.04", modelP: "0.965" },
  ];
  const negative = [
    { id: "getafe", fixtureId: "getafe", odds: "1.06", modelP: "0.940" },
    { id: "bayern", fixtureId: "bayern", odds: "1.10", modelP: "0.890" },
    { id: "inter", fixtureId: "inter", odds: "1.07", modelP: "0.925" },
    { id: "angers", fixtureId: "angers", odds: "1.08", modelP: "0.900" },
    { id: "napoli", fixtureId: "napoli", odds: "1.12", modelP: "0.870" },
  ];

  it("prices the five-leg edge slip and the quarter-Kelly stake", () => {
    const ticket = priceAcca(positive);
    expect(formatOdds(ticket.combinedOdds!)).toBe("1.56");
    expect(formatPct(ticket.modelHitRate!, 1)).toBe("68.0%");
    expect(formatPct(ticket.breakEvenP!, 1)).toBe("64.2%");
    expect(formatPoints(ticket.expectedReturn!.mul(100))).toBe("+6.0");
    const stake = suggestedStake({
      modelP: ticket.modelHitRate,
      decimalOdds: ticket.combinedOdds,
      bankroll: "50000",
      split: "quarter",
      expectedReturn: ticket.expectedReturn,
    });
    expect(formatNgn(stake)).toBe("₦1,349");
    expect(
      formatNgn(
        suggestedStake({
          modelP: ticket.modelHitRate,
          decimalOdds: ticket.combinedOdds,
          bankroll: "50000",
          split: "half",
          expectedReturn: ticket.expectedReturn,
        }),
      ),
    ).toBe("₦2,697");
    expect(
      formatNgn(
        suggestedStake({
          modelP: ticket.modelHitRate,
          decimalOdds: ticket.combinedOdds,
          bankroll: "50000",
          split: "full",
          expectedReturn: ticket.expectedReturn,
        }),
      ),
    ).toBe("₦5,394");
  });

  it("keeps the ten-leg negative-EV slip visible and stakes ₦0", () => {
    const ticket = priceAcca([...positive, ...negative]);
    expect(formatOdds(ticket.combinedOdds!)).toBe("2.35");
    expect(formatPct(ticket.modelHitRate!, 1)).toBe("41.2%");
    expect(formatPct(ticket.breakEvenP!, 1)).toBe("42.5%");
    expect(formatPoints(ticket.expectedReturn!.mul(100))).toBe("−3.0");
    expect(ticket.negativeEv).toBe(true);
    expect(ticket.negativeEdgeLegs).toBe(5);
    expect(formatNgn(payout("5000", ticket.combinedOdds!))).toBe("₦11,761");
    const averageBack = new Decimal(5000).mul(ticket.modelHitRate!).mul(ticket.combinedOdds!);
    expect(formatNgn(averageBack)).toBe("₦4,848");
    expect(
      suggestedStake({
        modelP: ticket.modelHitRate,
        decimalOdds: ticket.combinedOdds,
        bankroll: "50000",
        split: "quarter",
        expectedReturn: ticket.expectedReturn,
      }).eq(0),
    ).toBe(true);
  });

  it("matches the board edges", () => {
    expect(formatPoints(edgePoints("0.910", "1.12"))).toBe("+1.7");
    expect(formatPoints(edgePoints("0.941", "1.08"))).toBe("+1.5");
    expect(formatPoints(edgePoints("0.862", "1.18"))).toBe("+1.5");
    expect(formatPoints(edgePoints("0.965", "1.04"))).toBe("+0.3");
    expect(formatPoints(edgePoints("0.955", "1.05"))).toBe("+0.3");
    expect(formatPoints(edgePoints("0.940", "1.06"))).toBe("−0.3");
    expect(formatPoints(edgePoints("0.925", "1.07"))).toBe("−1.0");
    expect(formatPoints(edgePoints("0.890", "1.10"))).toBe("−1.9");
    expect(formatPoints(edgePoints("0.870", "1.12"))).toBe("−2.3");
    expect(formatPoints(edgePoints("0.900", "1.08"))).toBe("−2.6");
    expect(formatPct(impliedProbability("1.12"), 1)).toBe("89.3%");
  });
});

describe("same-match legs", () => {
  const legs = [
    { id: "ou", fixtureId: "city", odds: "1.18", modelP: "0.862" },
    { id: "dc", fixtureId: "city", odds: "1.04", modelP: "0.968" },
    { id: "other", fixtureId: "arsenal", odds: "1.08", modelP: "0.941" },
  ];

  it("does not multiply probabilities from one match", () => {
    const ticket = priceAcca(legs);
    const naive = naiveHitRate(["0.862", "0.968", "0.941"]);
    expect(ticket.sameMatch).toBe(true);
    expect(ticket.modelHitRate).toBeNull();
    expect(ticket.expectedReturn).toBeNull();
    expect(ticket.combinedOdds).not.toBeNull();
    expect(ticket.modelHitRate).not.toEqual(naive);
    expect(
      suggestedStake({
        modelP: ticket.modelHitRate,
        decimalOdds: ticket.combinedOdds,
        bankroll: "50000",
        split: "quarter",
        expectedReturn: ticket.expectedReturn,
      }).eq(0),
    ).toBe(true);
  });

  it("prices a founder-entered combined market instead of the pair", () => {
    const ticket = priceAcca(legs, [{ fixtureId: "city", odds: "1.25", modelP: "0.80" }]);
    expect(ticket.sameMatch).toBe(false);
    expect(ticket.legCount).toBe(2);
    expect(formatOdds(ticket.combinedOdds!)).toBe(formatOdds(new Decimal("1.25").mul("1.08")));
    expect(ticket.modelHitRate!.toFixed(6)).toBe(new Decimal("0.80").mul("0.941").toFixed(6));
  });
});

describe("whole naira", () => {
  it("drops kobo on the way into an input and never prints a decimal", () => {
    expect(wholeNairaDigits("5000.75")).toBe("5000");
    expect(wholeNairaDigits("₦1,349.40")).toBe("1349");
    expect(formatWholeNairaInput("5000.75")).toBe("5,000");
    expect(formatWholeNairaInput("50000")).toBe("50,000");
    for (const value of ["0.4", "1.5", "20.5", "1348.4", "20227.6", "5000"]) {
      expect(formatNgn(value)).not.toContain(".");
      expect(formatSignedNgn(value)).not.toContain(".");
    }
    expect(formatNgn("1.5")).toBe("₦2");
    expect(formatNgn("20.5")).toBe("₦20");
  });
});

describe("naira log figures", () => {
  it("signs profits the way the slip log does", () => {
    expect(formatSignedNgn(profit("2000", "2.31", true))).toBe("+₦2,620");
    expect(formatSignedNgn(profit("5000", "4.05", false))).toBe("−₦5,000");
    expect(formatSignedNgn(profit("3000", "1.62", true))).toBe("+₦1,860");
    expect(formatSignedNgn(profit("2500", "3.10", false))).toBe("−₦2,500");
    expect(formatSignedNgn(profit("4000", "1.95", true))).toBe("+₦3,800");
  });

  it("returns a negative full Kelly when the ticket is below fair", () => {
    expect(kellyFraction("0.1969", "4.05").isNeg()).toBe(true);
  });
});
