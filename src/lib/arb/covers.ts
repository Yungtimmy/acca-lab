import { D } from "@/lib/math/decimal";

export type Side = "home" | "draw" | "away";
export type ArbBook = "SportyBet" | "Pinnacle";

/** A price, with the SportyBet ids needed to turn it into a share code. */
export type PriceAt = { odds: string; marketId?: string; outcomeId?: string; specifier?: string | null };
export type Sheet = Partial<Record<Side, PriceAt>>;

export type CoverLeg = {
  book: ArbBook;
  pick: string;
  odds: string;
  marketId?: string;
  outcomeId?: string;
  specifier?: string | null;
};

export type Cover = {
  key: string;
  label: string;
  legs: CoverLeg[];
};

export const SIDE_LABEL: Record<Side, string> = { home: "Home", draw: "Draw", away: "Away" };

const DC_SIDES = [
  { key: "1X", label: "Home or draw", opposite: "away" },
  { key: "X2", label: "Draw or away", opposite: "home" },
  { key: "12", label: "Home or away", opposite: "draw" },
] as const;

export type DcKey = (typeof DC_SIDES)[number]["key"];

/** Keeps every outcome, at whichever book has the better price. Null if a side is missing. */
export function bestPriceCover(books: Array<{ book: ArbBook; sheet: Sheet }>): Cover | null {
  const legs: CoverLeg[] = [];
  for (const side of ["home", "draw", "away"] as const) {
    let best: CoverLeg | null = null;
    for (const entry of books) {
      const price = entry.sheet[side];
      if (!price || !(Number(price.odds) > 1)) continue;
      if (!best || D(price.odds).gt(D(best.odds))) {
        best = {
          book: entry.book,
          pick: SIDE_LABEL[side],
          odds: price.odds,
          marketId: price.marketId,
          outcomeId: price.outcomeId,
          ...(price.specifier ? { specifier: price.specifier } : {}),
        };
      }
    }
    if (!best) return null;
    legs.push(best);
  }
  const booksUsed = [...new Set(legs.map((leg) => leg.book))];
  return {
    key: "1x2",
    label: booksUsed.length === 1 ? `1X2 at ${booksUsed[0]}` : "Best 1X2 price across both books",
    legs,
  };
}

/**
 * A double chance on SportyBet against the one Pinnacle price that loses on
 * every other result. Two legs, both single bets, and together they cover the match.
 */
export function doubleChanceCovers(dc: Partial<Record<DcKey, PriceAt>>, pinnacle: Sheet): Cover[] {
  const covers: Cover[] = [];
  for (const side of DC_SIDES) {
    const sporty = dc[side.key];
    const fallback = pinnacle[side.opposite];
    if (!sporty || !fallback || !(Number(sporty.odds) > 1) || !(Number(fallback.odds) > 1)) continue;
    covers.push({
      key: `dc-${side.key}`,
      label: `SportyBet ${side.label.toLowerCase()} v Pinnacle ${SIDE_LABEL[side.opposite].toLowerCase()}`,
      legs: [
        {
          book: "SportyBet",
          pick: side.label,
          odds: sporty.odds,
          marketId: sporty.marketId,
          outcomeId: sporty.outcomeId,
          ...(sporty.specifier ? { specifier: sporty.specifier } : {}),
        },
        { book: "Pinnacle", pick: SIDE_LABEL[side.opposite], odds: fallback.odds },
      ],
    });
  }
  return covers;
}

/**
 * Every total line both books quote, covered at the best price on each side.
 * Lines Pinnacle did not price are skipped: a cover has to be placeable on both books.
 */
export function totalCovers(
  sporty: Array<{ point: string; over?: PriceAt; under?: PriceAt }>,
  pinnacle: Array<{ point: string; over: string; under: string }>,
  unit?: string,
): Cover[] {
  const covers: Cover[] = [];
  const byPoint = new Map(pinnacle.map((line) => [Number(line.point), line]));
  const suffix = unit ? ` ${unit}` : "";
  for (const line of sporty) {
    const pin = byPoint.get(Number(line.point));
    if (!pin || !line.over || !line.under) continue;
    const cover = bestPairCover(
      `total-${line.point}`,
      `Over and under ${line.point}${suffix}, best price across both books`,
      [
        {
          pick: `Over ${line.point}${suffix}`,
          prices: [
            { book: "SportyBet", price: line.over },
            { book: "Pinnacle", price: { odds: pin.over } },
          ],
        },
        {
          pick: `Under ${line.point}${suffix}`,
          prices: [
            { book: "SportyBet", price: line.under },
            { book: "Pinnacle", price: { odds: pin.under } },
          ],
        },
      ],
    );
    if (cover) covers.push(cover);
  }
  return covers;
}

export type PairSide = {
  pick: string;
  /** Every price for this side, at whichever book lists it. */
  prices: Array<{ book: ArbBook; price: PriceAt }>;
};

/**
 * A two-way market covered at the best price for each side. Used by basketball:
 * the winner, and each full-game total line both books quote. Null if a side is unpriced.
 */
export function bestPairCover(key: string, label: string, sides: PairSide[]): Cover | null {
  if (sides.length < 2) return null;
  const legs: CoverLeg[] = [];
  for (const side of sides) {
    let best: CoverLeg | null = null;
    for (const entry of side.prices) {
      const price = entry.price;
      if (!price || !(Number(price.odds) > 1)) continue;
      if (!best || D(price.odds).gt(D(best.odds))) {
        best = {
          book: entry.book,
          pick: side.pick,
          odds: price.odds,
          marketId: price.marketId,
          outcomeId: price.outcomeId,
          ...(price.specifier ? { specifier: price.specifier } : {}),
        };
      }
    }
    if (!best) return null;
    legs.push(best);
  }
  return { key, label, legs };
}
