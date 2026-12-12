import { D, Decimal } from "@/lib/math/decimal";
import { MAX_LEGS_PER_LEAGUE, PREFERRED_HIGH, PREFERRED_LOW } from "./gates";

/** Combined SportyBet odds may sit up to 10% above the target. */
export const ODDS_BAND = 0.1;
/**
 * Leg count the per-match price window is sized for. It only steers which side of
 * a match is offered to the search; it is not a cap on how many legs a slip gets.
 */
export const REFERENCE_LEGS = 6;
/** Matches handed to the exact search. Two halves of 2^10 subsets stay fast. */
const SEARCH_CAP = 20;

export type OutcomeQuote = {
  side: string;
  sharpP: string;
  odds: string;
  marketKey?: string;
  /** Lower numbers are the lower European leagues and are preferred when chances tie. */
  leagueRank?: number;
  leagueId?: string;
  kickoffMs?: number;
  /** False when the user ticked a market that has no sharp price. */
  fair?: boolean;
};

export type OptimizeMatch = {
  matchId: string;
  outcomes: OutcomeQuote[];
};

export type ChosenLeg = {
  matchId: string;
  side: string;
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
  side: string;
  marketKey: string;
  sharpP: number;
  odds: number;
  edge: number;
  leagueRank: number;
  leagueId: string;
  kickoffMs: number;
  fair: boolean;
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
  preferred: number;
  unfair: number;
  kickMin: number;
  kickMax: number;
};

/**
 * One outcome per match. Among slips that clear the target, take the fewest legs,
 * then the highest combined fair chance. Prices from 1.30 to 1.60 win a tie,
 * and kickoffs are spread when the chance is the same. At most two legs share a league.
 * There is no cap on the number of legs unless the caller passes maxLegs.
 */
export function optimizeSlip(
  matches: OptimizeMatch[],
  input: { targetOdds: string; maxLegs?: number | null; minSharp?: number | null; onePerMatch?: boolean },
): OptimizeResult {
  const target = D(input.targetOdds);
  if (target.lte(1)) return emptyResult();
  const maxLegs = legLimit(input.maxLegs);
  const minSharp = input.minSharp ?? 0;
  const onePerMatch = input.onePerMatch !== false;
  const hi = target.mul(new Decimal(1).plus(ODDS_BAND));
  const chosen = matches.flatMap((match) => {
    const first = bestSide(match, target, maxLegs, minSharp);
    if (!first) return [];
    if (onePerMatch) return [first];
    const rest = { ...match, outcomes: match.outcomes.filter((outcome) => outcome.marketKey !== first.marketKey) };
    const second = bestSide(rest, target, maxLegs, minSharp);
    return second ? [first, second] : [first];
  });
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

function bestSide(match: OptimizeMatch, target: Decimal, maxLegs: number, minSharp = 0): Item | null {
  const valid: Item[] = [];
  for (const outcome of match.outcomes) {
    if (!/^\d+(\.\d+)?$/.test(outcome.sharpP) || !/^\d+(\.\d+)?$/.test(outcome.odds)) continue;
    const sharpP = Number(outcome.sharpP);
    const odds = Number(outcome.odds);
    if (!Number.isFinite(sharpP) || !Number.isFinite(odds) || sharpP <= 0 || sharpP >= 1 || odds <= 1) continue;
    if (sharpP + 1e-9 < minSharp) continue;
    valid.push({
      matchId: match.matchId,
      side: outcome.side,
      marketKey: outcome.marketKey ?? outcome.side,
      sharpP,
      odds,
      edge: sharpP * odds,
      leagueRank: outcome.leagueRank ?? 5,
      leagueId: outcome.leagueId ?? "",
      kickoffMs: outcome.kickoffMs ?? 0,
      fair: outcome.fair !== false,
      sharpText: outcome.sharpP,
      oddsText: outcome.odds,
    });
  }
  if (valid.length === 0) return null;
  const needed = Math.pow(Number(target.toString()), 1 / Math.min(maxLegs, REFERENCE_LEGS));
  const low = needed * 0.75;
  const high = Math.max(needed * 2.2, 1.8);
  const useful = valid.filter((item) => item.odds >= low && item.odds <= high);
  const pool = useful.length > 0 ? useful : valid;
  pool.sort((a, b) => b.edge - a.edge || bandDistance(a.odds) - bandDistance(b.odds) || b.sharpP - a.sharpP);
  return pool[0];
}

function bandDistance(odds: number): number {
  if (odds >= PREFERRED_LOW && odds <= PREFERRED_HIGH) return 0;
  return Math.min(Math.abs(odds - PREFERRED_LOW), Math.abs(odds - PREFERRED_HIGH));
}

function capPool(items: Item[]): Item[] {
  if (items.length <= SEARCH_CAP) return items;
  const byEfficiency = [...items].sort((a, b) => a.leagueRank - b.leagueRank || efficiency(b) - efficiency(a));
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
    let preferred = 0;
    let unfair = 0;
    let kickMin = Number.POSITIVE_INFINITY;
    let kickMax = 0;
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
      if (item.odds >= PREFERRED_LOW && item.odds <= PREFERRED_HIGH) preferred += 1;
      if (!item.fair) unfair += 1;
      if (item.kickoffMs > 0) {
        kickMin = Math.min(kickMin, item.kickoffMs);
        kickMax = Math.max(kickMax, item.kickoffMs);
      }
    }
    if (tooMany) continue;
    halves.push({
      mask,
      count,
      logOdds,
      logHit,
      minEdge: count ? minEdge : 0,
      edgeSum,
      preferred,
      unfair,
      kickMin: kickMin === Number.POSITIVE_INFINITY ? 0 : kickMin,
      kickMax,
    });
  }
  return halves;
}

function rank(next: Half, prev: Half): number {
  if (next.unfair !== prev.unfair) return next.unfair - prev.unfair;
  if (next.count !== prev.count) return next.count - prev.count;
  if (Math.abs(next.logHit - prev.logHit) > 1e-12) return prev.logHit - next.logHit;
  if (next.preferred !== prev.preferred) return prev.preferred - next.preferred;
  const nextSpread = next.kickMax - next.kickMin;
  const prevSpread = prev.kickMax - prev.kickMin;
  if (nextSpread !== prevSpread) return prevSpread - nextSpread;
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
  const leagues = leagueIndex(items);
  const leftLeagues = lefts.map((half) => leagueCounts(leftItems, half.mask, leagues));
  const rightLeagues = rights.map((half) => leagueCounts(rightItems, half.mask, leagues));
  let best: { left: Half; right: Half; score: Half } | null = null;
  for (let li = 0; li < lefts.length; li += 1) {
    const left = lefts[li];
    const leftCounts = leftLeagues[li];
    if (leftCounts === null) continue;
    for (let ri = 0; ri < rights.length; ri += 1) {
      const right = rights[ri];
      const rightCounts = rightLeagues[ri];
      if (rightCounts === null) continue;
      const count = left.count + right.count;
      if (count === 0 || count > maxLegs) continue;
      if (!leagueOk(leftCounts, rightCounts)) continue;
      const logOdds = left.logOdds + right.logOdds;
      if (!rule.accept(logOdds)) continue;
      const score: Half = {
        mask: 0,
        count,
        logOdds,
        logHit: left.logHit + right.logHit,
        minEdge: combinedMin(left, right),
        edgeSum: left.edgeSum + right.edgeSum,
        preferred: left.preferred + right.preferred,
        unfair: left.unfair + right.unfair,
        kickMin: combinedKick(left.kickMin, right.kickMin, Math.min),
        kickMax: combinedKick(left.kickMax, right.kickMax, Math.max),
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

function leagueIndex(items: Item[]): Map<string, number> {
  const index = new Map<string, number>();
  for (const item of items) {
    if (item.leagueId && !index.has(item.leagueId)) index.set(item.leagueId, index.size);
  }
  return index;
}

/** Legs per league in one half, or null when that half alone breaks the league cap. */
function leagueCounts(items: Item[], mask: number, leagues: Map<string, number>): Uint8Array | null {
  const counts = new Uint8Array(leagues.size);
  for (let index = 0; index < items.length; index += 1) {
    if ((mask & (1 << index)) === 0) continue;
    const slot = leagues.get(items[index].leagueId);
    if (slot === undefined) continue;
    counts[slot] += 1;
    if (counts[slot] > MAX_LEGS_PER_LEAGUE) return null;
  }
  return counts;
}

function leagueOk(left: Uint8Array, right: Uint8Array): boolean {
  for (let slot = 0; slot < left.length; slot += 1) {
    if (left[slot] + right[slot] > MAX_LEGS_PER_LEAGUE) return false;
  }
  return true;
}

function combinedKick(left: number, right: number, pick: (a: number, b: number) => number): number {
  if (!left) return right;
  if (!right) return left;
  return pick(left, right);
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
  const ordered = [...items].sort((a, b) => a.matchId.localeCompare(b.matchId) || a.side.localeCompare(b.side));
  let combined = new Decimal(1);
  let hit = new Decimal(1);
  const fair = ordered.every((item) => item.fair);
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
    hitChance: fair ? hit.toFixed(6) : null,
    breakEven: breakEven.toFixed(6),
    ev: fair ? ev.toFixed(6) : null,
    targetMet: combined.gte(target),
    withinBand: combined.gte(target) && combined.lte(hi),
  };
}

/** No limit unless the caller asks for one. The search pool (at most SEARCH_CAP matches) is the only bound. */
function legLimit(maxLegs: number | null | undefined): number {
  if (maxLegs === null || maxLegs === undefined || !Number.isFinite(maxLegs) || maxLegs < 1) return Number.POSITIVE_INFINITY;
  return Math.floor(maxLegs);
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
