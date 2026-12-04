import type { OddsEvent } from "@/lib/data/odds-api";
import type { Sheet } from "./covers";

/** Pinnacle is the one sharp book a Nigerian account can actually place a bet on. */
export const ARB_BOOK = "Pinnacle";
export const ARB_BOOK_KEY = "pinnacle";

export type PinnacleMatch = {
  id: string;
  home: string;
  away: string;
  commence: string;
  odds: Partial<Record<"home" | "draw" | "away", string>>;
};

/** 1X2 only: one market keeps a scan to one credit per league. */
export function pinnacleOddsUrl(sportKey: string, apiKey: string): string {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKey}/odds`);
  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("regions", "eu");
  url.searchParams.set("markets", "h2h");
  url.searchParams.set("bookmakers", ARB_BOOK_KEY);
  url.searchParams.set("oddsFormat", "decimal");
  url.searchParams.set("dateFormat", "iso");
  return url.toString();
}

/** Keeps only events where Pinnacle prices all three 1X2 outcomes. */
export function parsePinnacleMatches(payload: unknown): PinnacleMatch[] {
  if (!Array.isArray(payload)) return [];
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
    if (!odds.home || !odds.draw || !odds.away) continue;
    rows.push({ id: event.id, home: event.home_team, away: event.away_team, commence: event.commence_time, odds });
  }
  return rows;
}

export function sheetFromPinnacle(match: PinnacleMatch): Sheet {
  const sheet: Sheet = {};
  for (const side of ["home", "draw", "away"] as const) {
    const price = match.odds[side];
    if (price) sheet[side] = { odds: price };
  }
  return sheet;
}
