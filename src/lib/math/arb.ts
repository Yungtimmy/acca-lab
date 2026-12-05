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
