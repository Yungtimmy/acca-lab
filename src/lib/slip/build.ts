import type { BoardLeg } from "@/lib/data/types";
import { edgePoints } from "@/lib/math/format";
import { Decimal } from "@/lib/math/decimal";
import { lagosDate } from "@/lib/data/time";

export function selectBuilderLegs(
  legs: BoardLeg[],
  opts: {
    targetOdds: string;
    /** Optional. Leave out to keep adding legs until the target is reached. */
    maxLegs?: number | null;
    minSharp: string;
    maxOdds: string;
    today?: string;
    priceOf: (leg: BoardLeg) => string | null;
    chanceOf: (leg: BoardLeg) => string | null;
  },
): BoardLeg[] {
  const minP = new Decimal(opts.minSharp);
  const maxO = new Decimal(opts.maxOdds);
  const target = new Decimal(opts.targetOdds);
  const eligible = legs.filter((leg) => {
    if (leg.example && !leg.featured) return false;
    if (opts.today && lagosDate(leg.kickoff) !== opts.today) return false;
    const price = opts.priceOf(leg);
    const chance = opts.chanceOf(leg);
    if (!price || !chance) return false;
    if (new Decimal(chance).lt(minP)) return false;
    if (new Decimal(price).gt(maxO)) return false;
    return true;
  });

  eligible.sort((a, b) => {
    const edgeA = edgePoints(opts.chanceOf(a)!, opts.priceOf(a)!);
    const edgeB = edgePoints(opts.chanceOf(b)!, opts.priceOf(b)!);
    if (!edgeA.eq(edgeB)) return edgeB.cmp(edgeA);
    return a.boardOrder - b.boardOrder;
  });

  const picked: BoardLeg[] = [];
  let combined = new Decimal(1);
  for (const leg of eligible) {
    if (opts.maxLegs != null && picked.length >= opts.maxLegs) break;
    if (picked.length > 0 && combined.gte(target)) break;
    picked.push(leg);
    combined = combined.mul(opts.priceOf(leg)!);
    if (combined.gte(target)) break;
  }

  return picked.sort((a, b) => a.slipOrder - b.slipOrder);
}
