import type { OddsEvent } from "@/lib/data/odds-api";
import type { Sheet } from "./covers";

/** Pinnacle is the one sharp book a Nigerian account can actually place a bet on. */
export const ARB_BOOK = "Pinnacle";
export const ARB_BOOK_KEY = "pinnacle";

export type PinnacleTotal = { point: string; over: string; under: string };

export type PinnacleMatch = {
  id: string;
  home: string;
  away: string;
  commence: string;
  odds: Partial<Record<"home" | "draw" | "away", string>>;
  /** Full-game over/under lines, both sides priced. Empty when the market was not asked for. */
  totals: PinnacleTotal[];
};

/** Moneyline only by default: one market keeps a scan to one credit per league. */
export function pinnacleOddsUrl(sportKey: string, apiKey: string, markets = "h2h"): string {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKey}/odds`);
  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("regions", "eu");
  url.searchParams.set("markets", markets);
  url.searchParams.set("bookmakers", ARB_BOOK_KEY);
  url.searchParams.set("oddsFormat", "decimal");
  url.searchParams.set("dateFormat", "iso");
  return url.toString();
}

/**
 * Keeps only events where Pinnacle prices every outcome of the result market.
 * Football needs the draw; a basketball moneyline is two-way, so pass `{ draw: false }`.
 */
export function parsePinnacleMatches(payload: unknown, opts: { draw?: boolean } = {}): PinnacleMatch[] {
  if (!Array.isArray(payload)) return [];
  const needDraw = opts.draw !== false;
  const rows: PinnacleMatch[] = [];
  for (const event of payload as OddsEvent[]) {
    if (!event || typeof event.id !== "string" || !event.home_team || !event.away_team || !event.commence_time) continue;
    const book = (event.bookmakers ?? []).find((item) => item.key === ARB_BOOK_KEY);
    const market = book?.markets?.find((item) => item.key === "h2h");
    if (!market) continue;
    const odds: PinnacleMatch["odds"] = {};
    for (const outcome of market.outcomes ?? []) {
      const price = Number(outcome.price);
      if (!Number.isFinite(price) || price <= 1) continue;
      const name = String(outcome.name ?? "").toLowerCase();
      if (name === "draw") odds.draw = String(price);
      else if (name === event.home_team.toLowerCase()) odds.home = String(price);
      else if (name === event.away_team.toLowerCase()) odds.away = String(price);
    }
    if (!odds.home || !odds.away || (needDraw && !odds.draw)) continue;
    rows.push({
      id: event.id,
      home: event.home_team,
      away: event.away_team,
      commence: event.commence_time,
      odds,
      totals: totalsFrom(book?.markets?.find((item) => item.key === "totals")),
    });
  }
  return rows;
}

function totalsFrom(market: { outcomes?: Array<{ name?: string; price?: number | string; point?: number | string }> } | undefined): PinnacleTotal[] {
  if (!market) return [];
  const byPoint = new Map<string, { over?: string; under?: string }>();
  for (const outcome of market.outcomes ?? []) {
    if (outcome.point === undefined || outcome.point === null) continue;
    const price = Number(outcome.price);
    if (!Number.isFinite(price) || price <= 1) continue;
    const point = String(outcome.point);
    const row = byPoint.get(point) ?? {};
    const name = String(outcome.name ?? "").toLowerCase();
    if (name === "over") row.over = String(price);
    else if (name === "under") row.under = String(price);
    byPoint.set(point, row);
  }
  const totals: PinnacleTotal[] = [];
  for (const [point, row] of byPoint) {
    if (row.over && row.under) totals.push({ point, over: row.over, under: row.under });
  }
  return totals;
}

export function sheetFromPinnacle(match: PinnacleMatch): Sheet {
  const sheet: Sheet = {};
  for (const side of ["home", "draw", "away"] as const) {
    const price = match.odds[side];
    if (price) sheet[side] = { odds: price };
  }
  return sheet;
}
