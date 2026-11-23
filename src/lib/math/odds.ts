import { D, Decimal } from "./decimal";

export type OddsFormat = "decimal" | "fractional" | "american";

const MAX_DEN = 100;

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/** Profit fraction (odds − 1) as a reduced fraction, e.g. 1.15 → "3/20". */
export function toFractional(decimalOdds: Decimal | string, maxDen = MAX_DEN): string {
  const profit = D(decimalOdds).minus(1);
  if (profit.lte(0)) return "0/1";

  let bestN = 0n;
  let bestD = 1n;
  let bestErr = profit.abs();

  for (let d = 1; d <= maxDen; d++) {
    const den = new Decimal(d);
    const num = profit.mul(den).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
    const err = profit.minus(num.div(den)).abs();
    if (err.lt(bestErr)) {
      bestErr = err;
      bestN = BigInt(num.toFixed(0));
      bestD = BigInt(d);
    }
    if (err.lte("1e-10")) break;
  }

  const g = gcd(bestN, bestD);
  return `${bestN / g}/${bestD / g}`;
}

export function fractionalToDecimal(text: string): Decimal | null {
  const match = text.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  const num = D(match[1]);
  const den = D(match[2]);
  if (den.lte(0)) return null;
  return num.div(den).plus(1);
}

/** American price from decimal odds. Uses the unicode minus, as the design does. */
export function toAmerican(decimalOdds: Decimal | string): string {
  const odds = D(decimalOdds);
  if (odds.lte(1)) throw new Error("Decimal odds must be greater than 1");
  if (odds.gte(2)) {
    const american = odds.minus(1).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
    return `+${american.toFixed(0)}`;
  }
  const american = new Decimal(100).div(odds.minus(1)).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
  return `−${american.toFixed(0)}`;
}

export function americanToDecimal(text: string): Decimal | null {
  const cleaned = text.trim().replace(/−/g, "-").replace(/^\+/, "");
  if (!/^-?\d+$/.test(cleaned)) return null;
  const american = D(cleaned);
  if (american.eq(0)) return null;
  if (american.gt(0)) return american.div(100).plus(1);
  return new Decimal(100).div(american.abs()).plus(1);
}

/** Book chance, still including the margin: 1 ÷ odds. */
export function impliedProbability(decimalOdds: Decimal | string): Decimal {
  const odds = D(decimalOdds);
  if (odds.lte(0)) throw new Error("Odds must be positive");
  return new Decimal(1).div(odds);
}

export function parseOdds(input: string, format: OddsFormat): Decimal | null {
  const text = input.trim();
  if (!text) return null;
  if (format === "decimal") {
    if (!/^\d+(\.\d+)?$/.test(text)) return null;
    const odds = D(text);
    return odds.gt(1) ? odds : null;
  }
  if (format === "fractional") return fractionalToDecimal(text);
  return americanToDecimal(text);
}
