import { D, Decimal } from "./decimal";
import { impliedProbability } from "./odds";

/**
 * Multiplicative (proportional) de-vig.
 * Fair probability of each outcome is its implied probability divided by the sum.
 * Works for 2-way and 3-way markets.
 */
export function devigMultiplicative(decimalOdds: Array<Decimal | string>): Decimal[] {
  if (decimalOdds.length < 2) {
    throw new Error("De-vig needs at least two outcomes");
  }
  const implied = decimalOdds.map((odds) => impliedProbability(odds));
  const sum = implied.reduce((total, q) => total.plus(q), new Decimal(0));
  if (sum.lte(0)) throw new Error("Implied probability sum must be positive");
  return implied.map((q) => q.div(sum));
}

/** Same method, named the way the plan describes it. */
export const devigProportional = devigMultiplicative;

/**
 * Power de-vig. Finds k so the implied probabilities raised to k sum to 1.
 * The stored sharp prices use the multiplicative method. This is the alternative.
 */
export function devigPower(decimalOdds: Array<Decimal | string>): Decimal[] {
  if (decimalOdds.length < 2) throw new Error("De-vig needs at least two outcomes");
  const implied = decimalOdds.map((odds) => impliedProbability(odds).toNumber());
  if (implied.some((q) => !Number.isFinite(q) || q <= 0)) throw new Error("Implied probability must be positive");
  let low = 0.05;
  let high = 5;
  for (let step = 0; step < 48; step += 1) {
    const mid = (low + high) / 2;
    const sum = implied.reduce((total, q) => total + Math.pow(q, mid), 0);
    if (sum > 1) low = mid;
    else high = mid;
  }
  const power = (low + high) / 2;
  const raised = implied.map((q) => Math.pow(q, power));
  const sum = raised.reduce((total, q) => total + q, 0);
  return raised.map((q) => new Decimal(q).div(sum));
}

/**
 * Exchange mid as the average of the back and lay implied probabilities,
 * returned as a decimal price.
 */
export function exchangeMidOdds(back: Decimal | string, lay: Decimal | string): Decimal {
  const midP = impliedProbability(back).plus(impliedProbability(lay)).div(2);
  if (midP.lte(0)) throw new Error("Mid probability must be positive");
  return new Decimal(1).div(midP);
}

/** Simple consensus: the mean of de-vigged probabilities, outcome by outcome. */
export function consensusProbabilities(books: Decimal[][]): Decimal[] {
  if (books.length === 0) throw new Error("Consensus needs at least one book");
  const width = books[0].length;
  if (books.some((book) => book.length !== width)) {
    throw new Error("Books must price the same outcomes");
  }
  return books[0].map((_, index) => {
    const total = books.reduce((sum, book) => sum.plus(book[index]), new Decimal(0));
    return total.div(books.length);
  });
}

/** 1X / X2 / 12 from a de-vigged 1X2. These overlap, so they are not re-normalised. */
export function deriveDoubleChance(home: Decimal | string, draw: Decimal | string, away: Decimal | string) {
  const h = D(home);
  const d = D(draw);
  const a = D(away);
  return {
    homeOrDraw: h.plus(d),
    awayOrDraw: a.plus(d),
    homeOrAway: h.plus(a),
  };
}
