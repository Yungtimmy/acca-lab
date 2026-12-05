import { bestPairCover, type Cover, type PriceAt } from "./covers";
import type { PinnacleMatch } from "./pinnacle";

type RawOutcome = { id?: string | number; odds?: string; isActive?: number };
type RawMarket = { id?: string | number; status?: number | string; specifier?: string | null; outcomes?: RawOutcome[] };

/** The SportyBet market ids a two-way sport uses: winner, and the game total. */
export type TwoWayMarketIds = { winner: string; total: string };

export type TwoWayPrices = {
  winner: { home?: PriceAt; away?: PriceAt };
  totals: Array<{ point: string; over?: PriceAt; under?: PriceAt }>;
};

/** Reads the two markets Pinnacle also prices, and only the total lines that Pinnacle listed. */
export function twoWayPrices(markets: unknown, ids: TwoWayMarketIds, points: Iterable<string>): TwoWayPrices {
  const wanted = new Set(points);
  const prices: TwoWayPrices = { winner: {}, totals: [] };
  if (!Array.isArray(markets)) return prices;
  for (const market of markets as RawMarket[]) {
    const marketId = String(market.id ?? "");
    if (market.status !== undefined && String(market.status) !== "0") continue;
    const specifier = market.specifier ?? null;
    if (marketId === ids.winner && !specifier) {
      for (const outcome of market.outcomes ?? []) {
        const price = priceOf(outcome, marketId, null);
        if (!price) continue;
        if (String(outcome.id ?? "") === "4") prices.winner.home = price;
        else if (String(outcome.id ?? "") === "5") prices.winner.away = price;
      }
    } else if (marketId === ids.total && specifier) {
      const point = specifier.replace(/^total=/, "");
      if (!wanted.has(point)) continue;
      const row: { point: string; over?: PriceAt; under?: PriceAt } = { point };
      for (const outcome of market.outcomes ?? []) {
        const price = priceOf(outcome, marketId, specifier);
        if (!price) continue;
        if (String(outcome.id ?? "") === "12") row.over = price;
        else if (String(outcome.id ?? "") === "13") row.under = price;
      }
      if (row.over || row.under) prices.totals.push(row);
    }
  }
  return prices;
}

/** One cover per shared market: the winner, then each total line both books quote. */
export function twoWayCovers(
  sporty: TwoWayPrices,
  pinnacle: PinnacleMatch,
  opts: { winnerLabel: string; totalUnit?: string },
): Cover[] {
  const covers: Cover[] = [];
  const home = sporty.winner.home;
  const away = sporty.winner.away;
  if (home && away && pinnacle.odds.home && pinnacle.odds.away) {
    const cover = bestPairCover("winner", opts.winnerLabel, [
      { pick: "Home", prices: [{ book: "SportyBet", price: home }, { book: "Pinnacle", price: { odds: pinnacle.odds.home } }] },
      { pick: "Away", prices: [{ book: "SportyBet", price: away }, { book: "Pinnacle", price: { odds: pinnacle.odds.away } }] },
    ]);
    if (cover) covers.push(cover);
  }
  const unit = opts.totalUnit ? ` ${opts.totalUnit}` : "";
  for (const line of sporty.totals) {
    const pin = pinnacle.totals.find((item) => item.point === line.point);
    if (!pin || !line.over || !line.under) continue;
    const cover = bestPairCover(`total-${line.point}`, `Over and under ${line.point}${unit}, best price across both books`, [
      { pick: `Over ${line.point}${unit}`, prices: [{ book: "SportyBet", price: line.over }, { book: "Pinnacle", price: { odds: pin.over } }] },
      { pick: `Under ${line.point}${unit}`, prices: [{ book: "SportyBet", price: line.under }, { book: "Pinnacle", price: { odds: pin.under } }] },
    ]);
    if (cover) covers.push(cover);
  }
  return covers;
}

function priceOf(outcome: RawOutcome, marketId: string, specifier: string | null): PriceAt | null {
  if (outcome.isActive === 0) return null;
  const odds = outcome.odds ?? "";
  if (!/^\d+(\.\d+)?$/.test(odds) || Number(odds) <= 1) return null;
  return { odds, marketId, outcomeId: String(outcome.id ?? ""), specifier };
}
