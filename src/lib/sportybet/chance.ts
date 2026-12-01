/** Slip win chance is the product of each leg's de-vigged sharp probability. */

export function product(values: number[]): number {
  return values.reduce((total, value) => total * value, 1);
}

export function runningProducts(values: number[]): number[] {
  const running: number[] = [];
  let chance = 1;
  for (const value of values) {
    chance *= value;
    running.push(chance);
  }
  return running;
}

/** Drop the lowest probabilities and return the product of what remains. */
export function withoutWeakest(values: number[], drop: number): number {
  const kept = [...values].sort((left, right) => right - left).slice(0, Math.max(0, values.length - drop));
  return product(kept);
}

export function losesAbout(chance: number): string {
  if (!(chance > 0) || chance >= 1) return "This slip loses rarely.";
  const landIn = Math.max(2, Math.round(1 / chance));
  const lose = landIn - 1;
  return `This slip loses about ${lose} ${lose === 1 ? "time" : "times"} in ${landIn}.`;
}
