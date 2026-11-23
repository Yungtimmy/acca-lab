import { D, Decimal } from "./decimal";

export function formatOdds(value: Decimal | string): string {
  return D(value).toFixed(2);
}

export function formatPct(probability: Decimal | string, digits: number): string {
  return `${D(probability).mul(100).toFixed(digits)}%`;
}

/** Percentage points, with a leading sign. Negatives use the unicode minus. */
export function formatPoints(points: Decimal | string): string {
  const value = D(points);
  const text = value.abs().toFixed(1);
  if (value.isNeg()) return `−${text}`;
  return `+${text}`;
}

export function formatAmountInput(value: string): string {
  if (!value) return "";
  const [whole, fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction !== undefined ? `${grouped}.${fraction}` : grouped;
}

/** Digits in front of any decimal point. Naira entry does not keep kobo. */
export function wholeNairaDigits(value: string): string {
  const whole = value.replace(/,/g, "").trim().split(".")[0] ?? "";
  return whole.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
}

export function formatWholeNairaInput(value: string): string {
  const digits = wholeNairaDigits(value);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatNgn(amount: Decimal | string): string {
  const rounded = D(amount).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
  const negative = rounded.isNeg();
  const digits = rounded.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return negative ? `−₦${digits}` : `₦${digits}`;
}

export function formatSignedNgn(amount: Decimal | string): string {
  const rounded = D(amount).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
  if (rounded.isZero()) return "₦0";
  if (rounded.isNeg()) return formatNgn(rounded);
  return `+${formatNgn(rounded)}`;
}

export function edgePoints(modelP: Decimal | string, decimalOdds: Decimal | string): Decimal {
  return D(modelP).minus(new Decimal(1).div(D(decimalOdds))).mul(100);
}
