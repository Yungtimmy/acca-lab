import { D, Decimal } from "./decimal";

export type ArbPrice = {
  /** Which book the price is at. */
  book: string;
  /** What the reader would see on the slip, e.g. "Home" or "Home or draw". */
  pick: string;
  odds: Decimal | string;
};

export type ArbStake = ArbPrice & {
  stake: Decimal;
  returns: Decimal;
};

export type ArbQuote = {
  /** Sum of 1/odds. Below 1 every outcome can be covered for a profit. */
  bookPct: Decimal;
  /** (1 / bookPct) − 1, as a share of the total staked. */
  margin: Decimal;
  arb: boolean;
  legs: ArbStake[];
};

/**
 * Price a full cover of a market.
 * Stakes are split in proportion to implied probability, so every outcome
 * returns the same amount. The margin is that return minus the total staked.
 */
export function quoteArb(prices: ArbPrice[], bankroll: Decimal | string): ArbQuote {
  if (prices.length < 2) throw new Error("An arb needs at least two outcomes");
  const total = D(bankroll);
  if (total.lte(0)) throw new Error("The bankroll must be above zero");

  const implied = prices.map((price) => {
    const odds = D(price.odds);
    if (odds.lte(1)) throw new Error("Every price must be above 1");
    return new Decimal(1).div(odds);
  });
  const bookPct = implied.reduce((sum, q) => sum.plus(q), new Decimal(0));
  if (bookPct.lte(0)) throw new Error("The book percentage must be positive");

  const legs = prices.map((price, index) => {
    const stake = total.mul(implied[index]).div(bookPct);
    return { ...price, stake, returns: stake.mul(D(price.odds)) };
  });

  return {
    bookPct,
    margin: new Decimal(1).div(bookPct).minus(1),
    arb: bookPct.lt(1),
    legs,
  };
}

export type NearestGap = {
  /** Index into the prices the cover was built from. */
  index: number;
  book: string;
  pick: string;
  /** Today's price. */
  odds: string;
  /** The price this leg needs for the cover to come back above the stake. */
  needed: string;
  /** How far the price has to rise, as a share of today's price. */
  movePct: Decimal;
};

/**
 * On a cover that loses, the single price that is closest to turning it into a gap.
 * Every other leg is held at its price, so this leg may take at most
 * 1 − (bookPct − 1/itsOdds) of the book. Null when the cover is already a gap
 * or when no one price could bring the total under 1 (the other legs read 100% between them).
 */
export function nearestGap(prices: ArbPrice[]): NearestGap | null {
  if (prices.length < 2) return null;
  const implied = prices.map((price) => new Decimal(1).div(D(price.odds)));
  const bookPct = implied.reduce((sum, q) => sum.plus(q), new Decimal(0));
  if (bookPct.lt(1)) return null;

  let best: NearestGap | null = null;
  prices.forEach((price, index) => {
    const rest = bookPct.minus(implied[index]);
    const share = new Decimal(1).minus(rest);
    if (share.lte(0)) return;
    const needed = new Decimal(1).div(share);
    const movePct = needed.div(D(price.odds)).minus(1);
    if (!best || movePct.lt(best.movePct)) {
      best = {
        index,
        book: price.book,
        pick: price.pick,
        odds: D(price.odds).toFixed(2),
        needed: needed.toDecimalPlaces(2, Decimal.ROUND_UP).toFixed(2),
        movePct,
      };
    }
  });
  return best;
}
