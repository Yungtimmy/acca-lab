/**
 * Gates in front of the builder, from the founder's settled SportyBet slips.
 * Fair probability is the stored multiplicative de-vig of Pinnacle and Betfair.
 * A market with no sharp price is break-even only, and stays out unless the user ticked it.
 */

export const VALUE_MIN = 1.02;
export const SHORT_ODDS = 1.2;
/** A price under 1.20 has to clear this, which is stricter than the normal value gate. */
export const SHORT_VALUE_MIN = 1.05;
export const DRAW_MAX = 0.24;
export const FAVOURITE_MIN = 0.5;
/** Away-side prices in a lower league under this line need the same stricter margin. */
export const AWAY_LOWER_ODDS = 1.35;
export const AWAY_LOWER_VALUE_MIN = 1.05;
export const MAX_LEGS_PER_LEAGUE = 2;
export const PREFERRED_LOW = 1.3;
export const PREFERRED_HIGH = 1.6;

/**
 * Leagues whose matches draw often enough that 12 (home or away) is blocked.
 * Ligue 2 is listed even though it is not on the daily poll.
 */
export const HIGH_DRAW_LEAGUES: Readonly<Record<string, string>> = {
  championship: "Championship",
  league1: "League One",
  league2: "League Two",
  seriea: "Serie A",
  serieb: "Serie B",
  segunda: "La Liga 2",
  ligue2: "Ligue 2",
};

export type Gate = "value" | "draw" | "draw-league" | "low-goals" | "short" | "away-favourite" | "half" | "no-sharp";

/** Fair P(over 2.5) below this means the match is priced as under-heavy, so 12 is blocked. */
export const LOW_GOALS_OVER = 0.5;

export type Side = "1" | "X" | "2" | "1X" | "12" | "X2" | "other";

export type Candidate = {
  leagueId: string;
  tier: "lower" | "top" | "europe" | "other";
  marketKey: string;
  side: Side;
  odds: number;
  /** Null when no sharp 1X2 (or derived double chance) is stored. */
  fairP: number | null;
  homeP: number | null;
  drawP: number | null;
  awayP: number | null;
  /** De-vigged P(over 2.5). Null when that line was not stored. */
  over25?: number | null;
  /** The user ticked a market with no sharp source. 1st-half legs stay blocked either way. */
  explicit: boolean;
};

export function sideOf(marketKey: string, outcomeId: string): Side {
  if (marketKey === "1x2" || marketKey === "fh_1x2") {
    if (outcomeId === "1") return "1";
    if (outcomeId === "2") return "X";
    if (outcomeId === "3") return "2";
  }
  if (marketKey === "dc" || marketKey === "fh_dc") {
    if (outcomeId === "9") return "1X";
    if (outcomeId === "10") return "12";
    if (outcomeId === "11") return "X2";
  }
  if (marketKey === "dnb" || marketKey === "fh_dnb") {
    if (outcomeId === "4") return "1";
    if (outcomeId === "5") return "2";
  }
  return "other";
}

export function isHalfMarket(marketKey: string): boolean {
  return marketKey.startsWith("fh_");
}

export function reviewCandidate(candidate: Candidate): { ok: boolean; dropped: Gate[] } {
  const dropped: Gate[] = [];
  if (isHalfMarket(candidate.marketKey)) dropped.push("half");
  const sharpSourced = candidate.marketKey === "1x2" || candidate.marketKey === "dc";
  if (candidate.fairP === null || !Number.isFinite(candidate.fairP) || candidate.fairP <= 0) {
    if (sharpSourced || !candidate.explicit) dropped.push("no-sharp");
    return { ok: dropped.length === 0, dropped };
  }
  const value = candidate.odds * candidate.fairP;
  if (value + 1e-9 < VALUE_MIN) dropped.push("value");
  if (candidate.side === "12") {
    if (candidate.leagueId in HIGH_DRAW_LEAGUES) dropped.push("draw-league");
    const favourite = Math.max(candidate.homeP ?? 0, candidate.awayP ?? 0);
    const drawOk = candidate.drawP !== null && candidate.drawP < DRAW_MAX && favourite + 1e-9 >= FAVOURITE_MIN;
    if (!drawOk) dropped.push("draw");
    if (candidate.over25 != null && candidate.over25 < LOW_GOALS_OVER) dropped.push("low-goals");
  }
  if (candidate.odds < SHORT_ODDS && value + 1e-9 < SHORT_VALUE_MIN) dropped.push("short");
  const awaySide = candidate.side === "2" || candidate.side === "X2";
  if (candidate.tier === "lower" && awaySide && candidate.odds < AWAY_LOWER_ODDS && value + 1e-9 < AWAY_LOWER_VALUE_MIN) {
    dropped.push("away-favourite");
  }
  return { ok: dropped.length === 0, dropped };
}
