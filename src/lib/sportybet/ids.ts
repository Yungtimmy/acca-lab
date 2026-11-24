/**
 * SportyBet Double Chance ids, checked against a live share on 24 Nov 2026.
 * Facts Centre and POST /orders/share both use market 10:
 * outcome 9 is 1X, 10 is 12, 11 is X2.
 */

export type DcSide = "1X" | "12" | "X2";

export const DC_SIDES: DcSide[] = ["1X", "12", "X2"];

export const DC_LABEL: Record<DcSide, string> = {
  "1X": "Home or draw",
  "12": "Home or away",
  "X2": "Draw or away",
};

export type DcIds = { marketId: "10"; outcomeId: "9" | "10" | "11" };

export const DC_FACTS: Record<DcSide, DcIds> = {
  "1X": { marketId: "10", outcomeId: "9" },
  "12": { marketId: "10", outcomeId: "10" },
  "X2": { marketId: "10", outcomeId: "11" },
};

export const DC_SHARE = DC_FACTS;

const BY_IDS = new Map<string, DcSide>();
for (const side of DC_SIDES) {
  BY_IDS.set(`${DC_FACTS[side].marketId}:${DC_FACTS[side].outcomeId}`, side);
}

export function dcSideFromIds(marketId: string, outcomeId: string): DcSide | null {
  return BY_IDS.get(`${marketId}:${outcomeId}`) ?? null;
}

export function shareIds(side: DcSide): DcIds {
  return DC_SHARE[side];
}

export function isShareDc(marketId: string, outcomeId: string): boolean {
  return dcSideFromIds(marketId, outcomeId) !== null;
}
