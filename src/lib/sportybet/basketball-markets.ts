/**
 * SportyBet Nigeria basketball ids read from
 * GET /api/ng/factsCenter/event?eventId=sr:match:73451904 on 5 Dec 2026.
 * Do not invent ids. Both markets include overtime, which is what Pinnacle prices.
 */

/** Winner: outcomes 4 (home) and 5 (away). */
export const BB_WINNER_MARKET = "219";
/** Match over/under, one market per line (specifier `total=x`): 12 over, 13 under. */
export const BB_TOTAL_MARKET = "225";

/** Share codes accept the basketball winner and full-game total selections. */
export function isBasketballShare(marketId: string, outcomeId: string, specifier: string | null): boolean {
  if (marketId === BB_WINNER_MARKET) return specifier === null && (outcomeId === "4" || outcomeId === "5");
  if (marketId === BB_TOTAL_MARKET) {
    return /^total=\d+(\.\d+)?$/.test(specifier ?? "") && (outcomeId === "12" || outcomeId === "13");
  }
  return false;
}
