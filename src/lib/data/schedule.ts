import type { LeagueTier } from "./leagues";
import { lagosDate, shiftDate } from "./time";

/** Today plus the six days after it, on the Africa/Lagos calendar. */
export const BOARD_DAYS = 7;
/** Odds are pulled for any league with a kickoff inside the board, not just the next 48 hours. */
export const LOOKAHEAD_MS = BOARD_DAYS * 24 * 60 * 60 * 1000;

/** Stop new odds requests once this much of the 500-credit month is spent. */
export const CREDIT_CEILING = 450;
export const CREDIT_RESERVE = 50;
/** Below this remaining balance, or at this used total, top leagues and cups drop to 1X2. */
export const TIGHT_USED = 300;
export const TIGHT_REMAINING = 200;

export const FULL_MARKETS = "h2h,spreads,totals";
export const SHORT_MARKETS = "h2h";
export const FULL_COST = 3;
export const SHORT_COST = 1;

export const SLIPS_LOAD_ERROR = "Couldn't load your slips.";
export const BOARD_LOAD_ERROR = "Couldn't load the board.";

export type CreditState = { used: number | null; remaining: number | null };

export function boardRange(now = new Date()): { from: Date; to: Date } {
  const today = lagosDate(now);
  const last = shiftDate(today, BOARD_DAYS - 1);
  const [startYear, startMonth, startDay] = today.split("-").map(Number);
  const [endYear, endMonth, endDay] = last.split("-").map(Number);
  return {
    from: new Date(Date.UTC(startYear, startMonth - 1, startDay, -1, 0, 0)),
    to: new Date(Date.UTC(endYear, endMonth - 1, endDay, 22, 59, 59)),
  };
}

/** True when a listed game starts between now and the end of the board window. */
export function gamesWithinLookahead(events: Array<{ commence_time: string }>, now = new Date()): boolean {
  const start = now.getTime();
  const end = start + LOOKAHEAD_MS;
  return events.some((event) => {
    const kickoff = new Date(event.commence_time).getTime();
    return Number.isFinite(kickoff) && kickoff >= start && kickoff <= end;
  });
}

export function canSpend(state: CreditState, cost: number): boolean {
  if (state.used !== null && state.used + cost > CREDIT_CEILING) return false;
  if (state.remaining !== null && state.remaining - cost < CREDIT_RESERVE) return false;
  return true;
}

export function budgetTight(state: CreditState): boolean {
  if (state.used !== null && state.used >= TIGHT_USED) return true;
  if (state.remaining !== null && state.remaining <= TIGHT_REMAINING) return true;
  return false;
}

/** Lower leagues keep three markets until the ceiling. Top leagues and cups drop to 1X2 first. */
export function marketsFor(tier: LeagueTier, state: CreditState): { markets: string; cost: number } | null {
  const full = canSpend(state, FULL_COST) ? { markets: FULL_MARKETS, cost: FULL_COST } : null;
  const short = canSpend(state, SHORT_COST) ? { markets: SHORT_MARKETS, cost: SHORT_COST } : null;
  if (tier === "lower") return full ?? short;
  if (!budgetTight(state) && full) return full;
  return short;
}

export function planOddsPulls(
  candidates: Array<{ id: string; tier: LeagueTier; inWindow: boolean }>,
  state: CreditState,
): Array<{ id: string; markets: string; cost: number }> {
  const rank: Record<LeagueTier, number> = { lower: 0, top: 1, europe: 2 };
  const ordered = candidates.filter((league) => league.inWindow).sort((a, b) => rank[a.tier] - rank[b.tier] || a.id.localeCompare(b.id));
  const running: CreditState = { used: state.used, remaining: state.remaining };
  const plan: Array<{ id: string; markets: string; cost: number }> = [];
  for (const league of ordered) {
    const choice = marketsFor(league.tier, running);
    if (!choice) continue;
    plan.push({ id: league.id, markets: choice.markets, cost: choice.cost });
    if (running.used !== null) running.used += choice.cost;
    if (running.remaining !== null) running.remaining -= choice.cost;
  }
  return plan;
}

export function withoutExample<T extends { example: boolean }>(rows: T[], live: boolean): T[] {
  if (!live) return rows;
  return rows.filter((row) => !row.example);
}

export function resolveSlips<T extends { example: boolean }>(
  rows: T[],
  opts: { live: boolean; failed: boolean },
  exampleFallback: T[],
): { example: boolean; slips: T[]; note: string | null } {
  if (opts.failed) {
    if (opts.live) return { example: false, slips: [], note: SLIPS_LOAD_ERROR };
    return { example: true, slips: exampleFallback, note: null };
  }
  const slips = withoutExample(rows, opts.live);
  if (!opts.live && slips.length === 0) return { example: true, slips: exampleFallback, note: null };
  return { example: !opts.live && slips.every((row) => row.example), slips, note: null };
}
