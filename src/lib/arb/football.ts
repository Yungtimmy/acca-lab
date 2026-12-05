import { legsFromEvent } from "@/lib/sportybet/markets";
import {
  bestPriceCover,
  doubleChanceCovers,
  totalCovers,
  type Cover,
  type DcKey,
  type PriceAt,
  type Sheet,
} from "./covers";
import { sheetFromPinnacle, type PinnacleMatch } from "./pinnacle";

/** The SportyBet markets a football cover can be built from. */
export const FOOTBALL_MARKETS = ["1x2", "dc", "ou"] as const;

export type FootballPrices = {
  result: Sheet;
  dc: Partial<Record<DcKey, PriceAt>>;
  totals: Array<{ point: string; over?: PriceAt; under?: PriceAt }>;
};

const RESULT_SIDES: Record<string, "home" | "draw" | "away"> = { "1": "home", "2": "draw", "3": "away" };
const DC_KEYS: Record<string, DcKey> = { "9": "1X", "10": "12", "11": "X2" };

/** Reads SportyBet's result, double chance and goal totals from one event's markets. */
export function footballPrices(markets: unknown): FootballPrices {
  const prices: FootballPrices = { result: {}, dc: {}, totals: [] };
  const totals = new Map<string, { point: string; over?: PriceAt; under?: PriceAt }>();
  for (const offer of legsFromEvent(markets, FOOTBALL_MARKETS)) {
    const price: PriceAt = {
      odds: offer.odds,
      marketId: offer.marketId,
      outcomeId: offer.outcomeId,
      ...(offer.specifier ? { specifier: offer.specifier } : {}),
    };
    if (offer.marketKey === "1x2") {
      const side = RESULT_SIDES[offer.outcomeId];
      if (side) prices.result[side] = price;
    } else if (offer.marketKey === "dc") {
      const key = DC_KEYS[offer.outcomeId];
      if (key) prices.dc[key] = price;
    } else if (offer.specifier?.startsWith("total=")) {
      const point = offer.specifier.slice("total=".length);
      const line = totals.get(point) ?? { point };
      if (offer.outcomeId === "12") line.over = price;
      else if (offer.outcomeId === "13") line.under = price;
      totals.set(point, line);
    }
  }
  prices.totals = [...totals.values()];
  return prices;
}

/**
 * One cover per shared market: the 1X2 result, each double chance against the
 * single Pinnacle price it beats, then every goal line both books quote.
 */
export function footballCovers(prices: FootballPrices, pinnacle: PinnacleMatch): Cover[] {
  const sheet = sheetFromPinnacle(pinnacle);
  return [
    bestPriceCover([
      { book: "SportyBet", sheet: prices.result },
      { book: "Pinnacle", sheet },
    ]),
    ...doubleChanceCovers(prices.dc, sheet),
    ...totalCovers(prices.totals, pinnacle.totals, "goals"),
  ].filter((cover): cover is Cover => cover !== null);
}
