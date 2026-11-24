import type { BoardLeg } from "@/lib/data/types";
import { LEAGUES } from "@/lib/data/leagues";
import { lagosDate, shiftDate } from "@/lib/data/time";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatNgn } from "@/lib/math/format";

export const EMPTY_LIVE_BOARD = "First odds pull at 7:00 AM WAT";
export const NO_GAMES_IN_RANGE = "No games in the next 7 days.";
export const EMPTY_SLIPS = "No slips yet. Save one from the Slip page.";
export const EMPTY_SLIP_TITLE = "No legs yet";
export const EMPTY_SLIP_BODY = "Add picks from the board, or set a target and let the builder pick legs with an edge";

export const BOARD_CHIPS = [
  { id: "all", label: "All" },
  { id: "handicap4", label: "Handicap +4" },
  { id: "double_chance", label: "Double chance" },
  { id: "totals", label: "Over/under" },
  { id: "h2h", label: "1X2" },
  { id: "btts", label: "BTTS" },
] as const;

export type BoardChip = (typeof BOARD_CHIPS)[number]["id"];

/** Three-letter crest, matching the design pack's short codes. */
export function teamCode(name: string): string {
  const shortened = name.replace(/^Man /, "M").replace(/^Aston /, "A").replace(/^Real /, "R");
  return shortened.slice(0, 3).toUpperCase();
}

export function lagosHeading(instant: Date | string = new Date()): string {
  const date = new Date(instant);
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "long" }).format(date);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", month: "short" }).format(date);
  return `${weekday} ${day} ${month}`;
}

export function sharpMatchCount(legs: BoardLeg[], day?: string): number {
  const pool = day ? legs.filter((leg) => lagosDate(leg.kickoff) === day) : legs;
  return new Set(pool.filter((leg) => leg.sharpP).map((leg) => leg.fixtureId)).size;
}

export function homeBlurb(matchCount: number, example: boolean, updatedLabel: string | null): string {
  const noun = matchCount === 1 ? "match" : "matches";
  const lead = `${matchCount} ${noun} with a sharp line.`;
  if (!example && updatedLabel && updatedLabel !== "—") return `${lead} Odds updated ${updatedLabel} WAT`;
  return `${lead} First odds pull at 7:00 WAT`;
}

export function successClock(label: string | null | undefined): string | null {
  if (!label || !/^\d{2}:\d{2}$/.test(label)) return null;
  return label;
}

export function apiCallsLine(
  credits: { remaining: number | null; budget: number; updatedLabel: string },
  opts: { example: boolean; pullSucceeded: boolean },
): string | null {
  if (!opts.example && !opts.pullSucceeded) return null;
  const when = successClock(credits.updatedLabel) ?? "—";
  const left = credits.remaining === null ? "—" : String(credits.remaining);
  return `Odds updated ${when} WAT · ${left} of ${credits.budget} API calls left`;
}

export type DayTab = { key: string; label: string };

export function dayTabs(kickoffs: Array<Date | string>, now = new Date()): DayTab[] {
  const today = lagosDate(now);
  const tomorrow = shiftDate(today, 1);
  const last = shiftDate(today, 6);
  const keys = [...new Set(kickoffs.map((kickoff) => lagosDate(kickoff)))].filter((key) => key >= today && key <= last).sort();
  return keys.map((key) => ({
    key,
    label: key === today ? "Today" : key === tomorrow ? "Tomorrow" : weekdayLabel(key),
  }));
}

function weekdayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(noon);
  return `${weekday} ${day}`;
}

export function boardEmptyMessage(input: {
  example: boolean;
  pullSucceeded: boolean;
  gamesInRange: number;
  filteredOut: boolean;
}): string {
  if (input.filteredOut) return "Nothing matches these filters.";
  if (input.gamesInRange === 0 && !input.example && !input.pullSucceeded) return EMPTY_LIVE_BOARD;
  if (input.gamesInRange === 0 && !input.example) return NO_GAMES_IN_RANGE;
  return "Nothing on the board for this day.";
}

/** A recorded pull that did not finish. Stored status text is not a failure by itself. */
export function isFailedPull(status: string | null | undefined): boolean {
  return status === "error" || status === "rate_limited";
}

/**
 * The line under "API calls left".
 * Quiet when the last pull succeeded, and in example mode.
 * A failed pull names the last successful Lagos time, or says none has landed yet.
 * Raw server text is never interpolated.
 */
export function oddsStatusLine(input: { example: boolean; failed: boolean; lastSuccessLabel: string | null }): string | null {
  if (input.example || !input.failed) return null;
  const clock = successClock(input.lastSuccessLabel);
  if (!clock) return "Couldn't refresh the odds yet.";
  return `Couldn't refresh the odds. Showing the ${clock} pull.`;
}

/** Green once the model is past the break-even tick, red when it is short. */
export function breakEvenTone(model: Decimal | null, breakEven: Decimal | null): "pos" | "neg" | "none" {
  if (!model || !breakEven) return "none";
  return model.gt(breakEven) ? "pos" : "neg";
}

export function stakeFigure(opts: {
  legs: number;
  sameMatch: boolean;
  combined: boolean;
  suggestion: Decimal | null;
}): string {
  if (opts.legs === 0 || opts.sameMatch || !opts.combined || opts.suggestion === null) return "—";
  return formatNgn(opts.suggestion);
}

export function isPlusFour(leg: BoardLeg): boolean {
  return leg.line === "4" || leg.line === "4.0" || /\+4\b/.test(leg.pick);
}

export function matchesChip(leg: BoardLeg, chip: BoardChip): boolean {
  if (chip === "all") return leg.featured || !leg.example;
  if (chip === "handicap4") return leg.market === "spreads" && isPlusFour(leg);
  return leg.market === chip;
}

export function compareForBoard(
  a: BoardLeg,
  b: BoardLeg,
  info: (leg: BoardLeg) => { edge: Decimal | null; chance: boolean },
): number {
  const tier = (leg: BoardLeg) => {
    const item = info(leg);
    if (item.edge !== null) return 0;
    if (item.chance) return 1;
    return 2;
  };
  const left = tier(a);
  const right = tier(b);
  if (left !== right) return left - right;
  const edgeA = info(a).edge;
  const edgeB = info(b).edge;
  if (edgeA !== null && edgeB !== null && !edgeA.eq(edgeB)) return edgeB.cmp(edgeA);
  return a.boardOrder - b.boardOrder;
}

export function boardRows(
  legs: BoardLeg[],
  opts: {
    dayKey: string;
    chip: BoardChip;
    league?: string;
    query: string;
    minSharp: boolean;
    chanceOf: (leg: BoardLeg) => string | null;
    edgeOf: (leg: BoardLeg) => Decimal | null;
  },
): BoardLeg[] {
  const query = opts.query.trim().toLowerCase();
  const filtered = legs.filter((leg) => {
    if (lagosDate(leg.kickoff) !== opts.dayKey) return false;
    if (!matchesChip(leg, opts.chip)) return false;
    if (opts.league && opts.league !== "all" && leg.league !== opts.league) return false;
    if (query) {
      const haystack = `${leg.home} ${leg.away} ${leg.league} ${leg.pick}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (opts.minSharp) {
      const chance = opts.chanceOf(leg);
      if (chance && new Decimal(chance).lt("0.85")) return false;
    }
    return true;
  });
  return filtered.sort((a, b) =>
    compareForBoard(a, b, (leg) => ({ edge: opts.edgeOf(leg), chance: Boolean(opts.chanceOf(leg)) })),
  );
}

export function groupByLeague(legs: BoardLeg[]): Array<{ league: string; legs: BoardLeg[] }> {
  const buckets = new Map<string, BoardLeg[]>();
  for (const leg of legs) {
    const list = buckets.get(leg.league) ?? [];
    list.push(leg);
    buckets.set(leg.league, list);
  }
  const rank = new Map(LEAGUES.map((league, index) => [league.name, index]));
  return [...buckets.entries()]
    .sort((a, b) => (rank.get(a[0]) ?? 100) - (rank.get(b[0]) ?? 100) || a[0].localeCompare(b[0]))
    .map(([league, items]) => ({ league, legs: items }));
}

/**
 * Today's positive-edge legs, one per match, inside the builder's default
 * window (sharp chance at least 85%, odds at most 1.30). Ordered for the ticket.
 */
export function positiveEdgeLegs(
  legs: BoardLeg[],
  today: string,
  priceOf: (leg: BoardLeg) => string | null,
  chanceOf: (leg: BoardLeg) => string | null,
): BoardLeg[] {
  const minP = new Decimal("0.85");
  const maxO = new Decimal("1.30");
  const bestByFixture = new Map<string, { leg: BoardLeg; edge: Decimal }>();
  for (const leg of legs) {
    if (leg.example && !leg.featured) continue;
    if (lagosDate(leg.kickoff) !== today) continue;
    const price = priceOf(leg);
    const chance = chanceOf(leg);
    if (!price || !chance) continue;
    if (new Decimal(chance).lt(minP) || new Decimal(price).gt(maxO)) continue;
    const edge = edgePoints(chance, price);
    if (!edge.gt(0)) continue;
    const current = bestByFixture.get(leg.fixtureId);
    if (!current || edge.gt(current.edge) || (edge.eq(current.edge) && leg.slipOrder < current.leg.slipOrder)) {
      bestByFixture.set(leg.fixtureId, { leg, edge });
    }
  }
  return [...bestByFixture.values()].map((item) => item.leg).sort((a, b) => a.slipOrder - b.slipOrder);
}
