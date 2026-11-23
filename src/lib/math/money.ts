import { D, Decimal } from "./decimal";

export function payout(stake: Decimal | string, decimalOdds: Decimal | string): Decimal {
  return D(stake).mul(D(decimalOdds));
}

export function profit(stake: Decimal | string, decimalOdds: Decimal | string, won: boolean): Decimal {
  const staked = D(stake);
  if (!won) return staked.neg();
  return staked.mul(D(decimalOdds)).minus(staked);
}

/** "about 1 time in 4" uses the unrounded combined odds, half-even to 0 dp. */
export function timesIn(combinedOdds: Decimal | string): string {
  return D(combinedOdds).toFixed(0);
}
