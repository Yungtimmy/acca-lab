/**
 * SportyBet Double Chance ids.
 *
 * Facts Centre (read prices on pcUpcomingEvents / event) uses market 10.
 * betsignal's MARKET_MAP posts that same pair to /orders/share, and linecraft's
 * share example does too. A loaded code comes back as market 11 with outcomes
 * 4/5/6 — that pair is for reading a code, not for creating one.
 */

export type DcSide = "1X" | "12" | "X2";

export const DC_SIDES: DcSide[] = ["1X", "12", "X2"];

export const DC_LABEL: Record<DcSide, string> = {
  "1X": "Home or draw",
  "12": "Home or away",
  "X2": "Draw or away",
};

type DcIds = { marketId: string; outcomeId: string };

/** Facts Centre market 10. Also the ids POST /orders/share accepts for a new code. */
export const DC_FACTS: Record<DcSide, DcIds> = {
  "1X": { marketId: "10", outcomeId: "9" },
  "12": { marketId: "10", outcomeId: "10" },
  "X2": { marketId: "10", outcomeId: "11" },
};

export const DC_SHARE = DC_FACTS;

/** Ids a loaded booking code uses for the same three Double Chance sides. */
export const DC_LOADED: Record<DcSide, DcIds> = {
  "1X": { marketId: "11", outcomeId: "4" },
  "12": { marketId: "11", outcomeId: "5" },
  "X2": { marketId: "11", outcomeId: "6" },
};

const BY_IDS = new Map<string, DcSide>();
for (const side of DC_SIDES) {
  BY_IDS.set(`${DC_FACTS[side].marketId}:${DC_FACTS[side].outcomeId}`, side);
  BY_IDS.set(`${DC_LOADED[side].marketId}:${DC_LOADED[side].outcomeId}`, side);
}

export function dcSideFromIds(marketId: string, outcomeId: string): DcSide | null {
  return BY_IDS.get(`${marketId}:${outcomeId}`) ?? null;
}

export function shareIds(side: DcSide): DcIds {
  return DC_SHARE[side];
}

export function isShareDc(marketId: string, outcomeId: string): boolean {
  return DC_SIDES.some((side) => DC_SHARE[side].marketId === marketId && DC_SHARE[side].outcomeId === outcomeId);
}
