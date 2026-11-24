import { D, Decimal } from "@/lib/math/decimal";
import type { DcSide } from "./ids";

/** Combined SportyBet odds may sit up to 10% above the target. */
export const ODDS_BAND = 0.1;
export const DEFAULT_MAX_LEGS = 12;
export const MAX_LEGS_CAP = 15;
const SEARCH_CAP = 20;

export type OutcomeQuote = {
  side: DcSide;
  sharpP: string;
  odds: string;
};

export type OptimizeMatch = {
  matchId: string;
  outcomes: OutcomeQuote[];
};

export type ChosenLeg = {
  matchId: string;
  side: DcSide;
  sharpP: string;
  odds: string;
  edge: string;
};

export type OptimizeResult = {
  legs: ChosenLeg[];
  combinedOdds: string | null;
  hitChance: string | null;
  breakEven: string | null;
  ev: string | null;
  targetMet: boolean;
  withinBand: boolean;
};

type Item = {
  matchId: string;
  side: DcSide;
  sharpP: number;
  odds: number;
  edge: number;
  sharpText: string;
  oddsText: string;
};

type Half = {
  mask: number;
  count: number;
  logOdds: number;
  logHit: number;
  minEdge: number;
  edgeSum: number;
};

/**
 * One Double Chance side per match (the best edge: sharp probability × SportyBet odds),
 * then the subset whose sharp hit chance is highest while the SportyBet product
 * clears the target. A product up to 10% over the target is preferred.
 * Ties prefer the least-negative worst edge, then the higher total edge.
 */
export function optimizeSlip(
  matches: OptimizeMatch[],
  input: { targetOdds: string; maxLegs?: number | null },
): OptimizeResult {
  const target = D(input.targetOdds);
  if (target.lte(1)) return emptyResult();
  const maxLegs = clampLegs(input.maxLegs);
  const hi = target.mul(new Decimal(1).plus(ODDS_BAND));
  const chosen = matches
    .map(bestSide)
    .filter((item): item is Item => item !== null);
  const pool = capPool(chosen);
  const band = search(pool, maxLegs, {
    accept: (logOdds) => logOdds >= Math.log(Number(target.toString())) - 1e-8 && logOdds <= Math.log(Number(hi.toString())) + 1e-8,
    better: (next, prev) => rank(next, prev),
    confirm: (odds) => odds.gte(target) && odds.lte(hi),
  });
  const picked =
    band ??
    search(pool, maxLegs, {
      accept: (logOdds) => logOdds >= Math.log(Number(target.toString())) - 1e-8,
      better: (next, prev) => {
        if (next.logOdds !== prev.logOdds) return next.logOdds - prev.logOdds;
        return rank(next, prev);
      },
      confirm: (odds) => odds.gte(target),
    }) ??
    search(pool, maxLegs, {
      accept: () => true,
      better: (next, prev) => {
        if (next.logOdds !== prev.logOdds) return prev.logOdds - next.logOdds;
        return rank(next, prev);
      },
      confirm: (odds) => odds.lt(target),
    });

  if (!picked || picked.items.length === 0) return emptyResult();
  return priceLegs(picked.items, target, hi);
}

function bestSide(match: OptimizeMatch): Item | null {
  let best: Item | null = null;
  for (const outcome of match.outcomes) {
    if (!/^\d+(\.\d+)?$/.test(outcome.sharpP) || !/^\d+(\.\d+)?$/.test(outcome.odds)) continue;
    const sharpP = Number(outcome.sharpP);
    const odds = Number(outcome.odds);
    if (!Number.isFinite(sharpP) || !Number.isFinite(odds) || sharpP <= 0 || sharpP >= 1 || odds <= 1) continue;
    const edge = sharpP * odds;
    const item: Item = {
      matchId: match.matchId,
      side: outcome.side,
      sharpP,
      odds,
      edge,
      sharpText: outcome.sharpP,
      oddsText: outcome.odds,
    };
    if (!best || edge > best.edge + 1e-12 || (Math.abs(edge - best.edge) <= 1e-12 && sideOrder(outcome.side) < sideOrder(best.side))) {
      best = item;
    }
  }
  return best;
}

function sideOrder(side: DcSide): number {
  if (side === "1X") return 0;
  if (side === "X2") return 1;
  return 2;
}

function capPool(items: Item[]): Item[] {
  if (items.length <= SEARCH_CAP) return items;
  const byEfficiency = [...items].sort((a, b) => efficiency(b) - efficiency(a));
  const byOdds = [...items].sort((a, b) => b.odds - a.odds);
  const picked: Item[] = [];
  const seen = new Set<string>();
  for (const item of [...byEfficiency.slice(0, 14), ...byOdds.slice(0, 8)]) {
    if (seen.has(item.matchId)) continue;
    seen.add(item.matchId);
    picked.push(item);
    if (picked.length >= SEARCH_CAP) break;
  }
  return picked;
}

function efficiency(item: Item): number {
  return Math.log(item.sharpP) / Math.log(item.odds);
}

function enumerate(items: Item[], maxLegs: number): Half[] {
  const halves: Half[] = [];
  const total = 1 << items.length;
  for (let mask = 0; mask < total; mask += 1) {
    let count = 0;
    let logOdds = 0;
    let logHit = 0;
    let minEdge = Number.POSITIVE_INFINITY;
    let edgeSum = 0;
    let tooMany = false;
    for (let index = 0; index < items.length; index += 1) {
      if ((mask & (1 << index)) === 0) continue;
      count += 1;
      if (count > maxLegs) {
        tooMany = true;
        break;
      }
      const item = items[index];
      logOdds += Math.log(item.odds);
      logHit += Math.log(item.sharpP);
      edgeSum += item.edge;
      if (item.edge < minEdge) minEdge = item.edge;
    }
    if (tooMany) continue;
    halves.push({ mask, count, logOdds, logHit, minEdge: count ? minEdge : 0, edgeSum });
  }
  return halves;
}

function rank(next: { logHit: number; minEdge: number; edgeSum: number }, prev: { logHit: number; minEdge: number; edgeSum: number }): number {
  if (Math.abs(next.logHit - prev.logHit) > 1e-12) return prev.logHit - next.logHit;
  if (Math.abs(next.minEdge - prev.minEdge) > 1e-12) return prev.minEdge - next.minEdge;
  return prev.edgeSum - next.edgeSum;
}

function search(
  items: Item[],
  maxLegs: number,
  rule: {
    accept: (logOdds: number) => boolean;
    better: (next: Half & { logOdds: number; logHit: number; minEdge: number; edgeSum: number }, prev: Half & { logOdds: number }) => number;
    confirm: (odds: Decimal) => boolean;
  },
): { items: Item[] } | null {
  if (items.length === 0) return null;
  const mid = Math.ceil(items.length / 2);
  const leftItems = items.slice(0, mid);
  const rightItems = items.slice(mid);
  const lefts = enumerate(leftItems, maxLegs);
  const rights = enumerate(rightItems, maxLegs);
  let best: { left: Half; right: Half; score: Half } | null = null;
  for (const left of lefts) {
    for (const right of rights) {
      const count = left.count + right.count;
      if (count === 0 || count > maxLegs) continue;
      const logOdds = left.logOdds + right.logOdds;
      if (!rule.accept(logOdds)) continue;
      const score: Half = {
        mask: 0,
        count,
        logOdds,
        logHit: left.logHit + right.logHit,
        minEdge: combinedMin(left, right),
        edgeSum: left.edgeSum + right.edgeSum,
      };
      if (best && rule.better(score, best.score) >= 0) continue;
      const odds = decimalOdds(leftItems, left.mask).mul(decimalOdds(rightItems, right.mask));
      if (!rule.confirm(odds)) continue;
      best = { left, right, score };
    }
  }
  if (!best) return null;
  return { items: [...masked(leftItems, best.left.mask), ...masked(rightItems, best.right.mask)] };
}

function combinedMin(left: Half, right: Half): number {
  if (left.count === 0) return right.minEdge;
  if (right.count === 0) return left.minEdge;
  return Math.min(left.minEdge, right.minEdge);
}

function masked(items: Item[], mask: number): Item[] {
  const chosen: Item[] = [];
  for (let index = 0; index < items.length; index += 1) {
    if ((mask & (1 << index)) !== 0) chosen.push(items[index]);
  }
  return chosen;
}

function decimalOdds(items: Item[], mask: number): Decimal {
  let odds = new Decimal(1);
  for (const item of masked(items, mask)) odds = odds.mul(item.oddsText);
  return odds;
}

function priceLegs(items: Item[], target: Decimal, hi: Decimal): OptimizeResult {
  const ordered = [...items].sort((a, b) => a.matchId.localeCompare(b.matchId) || sideOrder(a.side) - sideOrder(b.side));
  let combined = new Decimal(1);
  let hit = new Decimal(1);
  for (const item of ordered) {
    combined = combined.mul(item.oddsText);
    hit = hit.mul(item.sharpText);
  }
  const breakEven = new Decimal(1).div(combined);
  const ev = hit.mul(combined).minus(1);
  return {
    legs: ordered.map((item) => ({
      matchId: item.matchId,
      side: item.side,
      sharpP: D(item.sharpText).toFixed(6),
      odds: D(item.oddsText).toFixed(2),
      edge: D(item.sharpText).mul(item.oddsText).minus(1).toFixed(6),
    })),
    combinedOdds: combined.toFixed(6),
    hitChance: hit.toFixed(6),
    breakEven: breakEven.toFixed(6),
    ev: ev.toFixed(6),
    targetMet: combined.gte(target),
    withinBand: combined.gte(target) && combined.lte(hi),
  };
}

function clampLegs(maxLegs: number | null | undefined): number {
  if (maxLegs === null || maxLegs === undefined || !Number.isFinite(maxLegs)) return DEFAULT_MAX_LEGS;
  return Math.max(1, Math.min(MAX_LEGS_CAP, Math.floor(maxLegs)));
}

function emptyResult(): OptimizeResult {
  return {
    legs: [],
    combinedOdds: null,
    hitChance: null,
    breakEven: null,
    ev: null,
    targetMet: false,
    withinBand: false,
  };
}
