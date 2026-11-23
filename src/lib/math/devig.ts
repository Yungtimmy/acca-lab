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
