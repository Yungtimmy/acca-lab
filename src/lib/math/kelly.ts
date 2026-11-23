import { D, Decimal } from "./decimal";

export type KellySplit = "quarter" | "half" | "full";

export function kellyMultiplier(split: KellySplit): Decimal {
  if (split === "quarter") return new Decimal(1).div(4);
  if (split === "half") return new Decimal(1).div(2);
  return new Decimal(1);
}

/**
 * Full Kelly fraction of bankroll.
 * f* = (p × (O − 1) − (1 − p)) / (O − 1)
 */
export function kellyFraction(modelP: Decimal | string, decimalOdds: Decimal | string): Decimal {
  const p = D(modelP);
  const odds = D(decimalOdds);
  const net = odds.minus(1);
  if (net.lte(0)) return new Decimal(0);
  return p.mul(net).minus(new Decimal(1).minus(p)).div(net);
}

/**
 * Suggested stake in naira. Zero when EV is missing or not positive,
 * or when full Kelly itself is not positive. Never above the bankroll.
 */
export function suggestedStake(input: {
  modelP: Decimal | string | null;
  decimalOdds: Decimal | string | null;
  bankroll: Decimal | string;
  split: KellySplit;
  expectedReturn: Decimal | string | null;
}): Decimal {
  const { modelP, decimalOdds, split, expectedReturn } = input;
  const bankroll = D(input.bankroll);
  if (modelP === null || decimalOdds === null || expectedReturn === null) return new Decimal(0);
  if (D(expectedReturn).lte(0)) return new Decimal(0);
  const full = kellyFraction(modelP, decimalOdds);
  if (full.lte(0)) return new Decimal(0);
  const stake = bankroll.mul(full).mul(kellyMultiplier(split));
  if (stake.gt(bankroll)) return bankroll;
  if (stake.isNeg()) return new Decimal(0);
  return stake;
}
