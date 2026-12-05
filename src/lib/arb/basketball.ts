import { BB_TOTAL_MARKET, BB_WINNER_MARKET } from "@/lib/sportybet/basketball-markets";
import type { Cover } from "./covers";
import type { PinnacleMatch } from "./pinnacle";
import { twoWayCovers, twoWayPrices, type TwoWayPrices } from "./two-way";

export type BasketballPrices = TwoWayPrices;

const BASKETBALL_IDS = { winner: BB_WINNER_MARKET, total: BB_TOTAL_MARKET };

/** Reads the two markets Pinnacle also prices, and only the total lines that Pinnacle listed. */
export function basketballPrices(markets: unknown, points: Iterable<string>): BasketballPrices {
  return twoWayPrices(markets, BASKETBALL_IDS, points);
}

/** One cover per shared market: the winner, then each total line both books quote. */
export function basketballCovers(sporty: BasketballPrices, pinnacle: PinnacleMatch): Cover[] {
  return twoWayCovers(sporty, pinnacle, { winnerLabel: "Match winner, best price across both books" });
}
