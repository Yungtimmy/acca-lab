/**
 * SportyBet Nigeria combat-sport ids read from
 * GET /api/ng/factsCenter/event?eventId=sr:match:77402380 (MMA, 12 Dec 2026)
 * and sr:match:77400970 (boxing, 5 Dec 2026). Do not invent ids.
 */

/** Fight winner: outcomes 4 (home fighter) and 5 (away fighter). */
export const FIGHT_WINNER_MARKET = "186";
/** Total rounds, one market per line (specifier `total=x`): 12 over, 13 under. */
export const FIGHT_TOTAL_MARKET = "18";

/** Share codes accept the fight winner and the rounds total. */
export function isFightShare(marketId: string, outcomeId: string, specifier: string | null): boolean {
  if (marketId === FIGHT_WINNER_MARKET) return specifier === null && (outcomeId === "4" || outcomeId === "5");
  if (marketId === FIGHT_TOTAL_MARKET) {
    return /^total=\d+(\.\d+)?$/.test(specifier ?? "") && (outcomeId === "12" || outcomeId === "13");
  }
  return false;
}
