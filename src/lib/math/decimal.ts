import Decimal from "decimal.js";

// Match Python format()'s half-even rounding, which build.py uses for naira and percents.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

export { Decimal };

export function D(value: Decimal | string | number): Decimal {
  if (value instanceof Decimal) return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Odds math does not accept non-finite numbers");
    }
    return new Decimal(value.toString());
  }
  return new Decimal(value);
}
