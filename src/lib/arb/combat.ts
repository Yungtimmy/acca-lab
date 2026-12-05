import { FIGHT_TOTAL_MARKET, FIGHT_WINNER_MARKET } from "@/lib/sportybet/combat-markets";
import type { Cover } from "./covers";
import type { PinnacleMatch } from "./pinnacle";
import { twoWayCovers, twoWayPrices, type TwoWayPrices } from "./two-way";

export type FightPrices = TwoWayPrices;

export const FIGHT_IDS = { winner: FIGHT_WINNER_MARKET, total: FIGHT_TOTAL_MARKET };

/** Reads the winner and the rounds lines Pinnacle also quoted. */
export function fightPrices(markets: unknown, points: Iterable<string>): FightPrices {
  return twoWayPrices(markets, FIGHT_IDS, points);
}

/** One cover per shared market: the fight winner, then each rounds line both books quote. */
export function fightCovers(sporty: FightPrices, pinnacle: PinnacleMatch): Cover[] {
  return twoWayCovers(sporty, pinnacle, {
    winnerLabel: "Fight winner, best price across both books",
    totalUnit: "rounds",
  });
}
