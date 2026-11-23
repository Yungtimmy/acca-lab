import { D, Decimal } from "./decimal";
import { impliedProbability } from "./odds";

export type AccaLeg = {
  id: string;
  fixtureId: string;
  /** Bookie decimal odds. Null until the founder types a price. */
  odds: Decimal | string | null;
  /** Model probability, 0–1. Sharp consensus, or a labelled manual override. */
  modelP: Decimal | string | null;
};

export type CombinedMarket = {
  fixtureId: string;
  odds: Decimal | string;
  modelP: Decimal | string;
};

export type AccaTicket = {
  legCount: number;
  combinedOdds: Decimal | null;
  /** Product of model probabilities. Null when same-match legs are unresolved or a p is missing. */
  modelHitRate: Decimal | null;
  /** Product of 1/odds. Still includes the book margin. */
  impliedHitRate: Decimal | null;
  /** 1 / combined odds. */
  breakEvenP: Decimal | null;
  /** modelHitRate × combinedOdds − 1. Null when the hit rate is not independent. */
  expectedReturn: Decimal | null;
  sameMatch: boolean;
  sameMatchFixtureIds: string[];
  negativeEv: boolean;
  negativeEdgeLegs: number;
  pricedLegs: number;
};

function product(values: Decimal[]): Decimal {
  return values.reduce((total, value) => total.mul(value), new Decimal(1));
}

/**
 * Price an accumulator.
 * Legs that share a fixture are not multiplied. Pass a combined market to
 * replace that fixture's legs with one joint price and one joint probability.
 */
export function priceAcca(legs: AccaLeg[], combined: CombinedMarket[] = []): AccaTicket {
  const replaced = new Set(combined.map((item) => item.fixtureId));
  const working: AccaLeg[] = legs.filter((leg) => !replaced.has(leg.fixtureId));
  for (const item of combined) {
    working.push({
      id: `combined:${item.fixtureId}`,
      fixtureId: `combined:${item.fixtureId}`,
      odds: item.odds,
      modelP: item.modelP,
    });
  }

  const counts = new Map<string, number>();
  for (const leg of working) {
    counts.set(leg.fixtureId, (counts.get(leg.fixtureId) ?? 0) + 1);
  }
  const sameMatchFixtureIds = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  const sameMatch = sameMatchFixtureIds.length > 0;

  const priced = working.filter((leg) => leg.odds !== null && D(leg.odds).gt(1));
  const combinedOdds = priced.length === working.length && working.length > 0 ? product(priced.map((leg) => D(leg.odds!))) : null;
  const impliedHitRate =
    combinedOdds === null ? null : product(priced.map((leg) => impliedProbability(leg.odds!)));
  const breakEvenP = combinedOdds === null ? null : new Decimal(1).div(combinedOdds);

  const modelled = working.filter((leg) => leg.modelP !== null);
  const modelHitRate =
    !sameMatch && modelled.length === working.length && working.length > 0
      ? product(modelled.map((leg) => D(leg.modelP!)))
      : null;

  const expectedReturn =
    modelHitRate !== null && combinedOdds !== null ? modelHitRate.mul(combinedOdds).minus(1) : null;

  let negativeEdgeLegs = 0;
  if (!sameMatch) {
    for (const leg of working) {
      if (leg.odds === null || leg.modelP === null) continue;
      const edge = D(leg.modelP).minus(impliedProbability(leg.odds));
      if (edge.lte(0)) negativeEdgeLegs += 1;
    }
  } else {
    for (const leg of working) {
      if (leg.odds === null || leg.modelP === null) continue;
      const edge = D(leg.modelP).minus(impliedProbability(leg.odds));
      if (edge.lte(0)) negativeEdgeLegs += 1;
    }
  }

  return {
    legCount: working.length,
    combinedOdds,
    modelHitRate,
    impliedHitRate,
    breakEvenP,
    expectedReturn,
    sameMatch,
    sameMatchFixtureIds,
    negativeEv: expectedReturn !== null && expectedReturn.lt(0),
    negativeEdgeLegs,
    pricedLegs: priced.length,
  };
}

/** Naive product, exported so tests can prove the ticket does not use it. */
export function naiveHitRate(probabilities: Array<Decimal | string>): Decimal {
  return product(probabilities.map((p) => D(p)));
}
