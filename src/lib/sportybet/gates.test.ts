import { describe, expect, it } from "vitest";
import { reviewCandidate, type Candidate, type Gate } from "./gates";
import { leagueTrust } from "./league-trust";

/**
 * Sharp 1X2 numbers below are test fixtures, not a recorded Pinnacle pull.
 * They are labelled so each settled loser trips the gate that matches how it lost.
 */
type Evidence = {
  name: string;
  result: string;
  candidate: Candidate;
  dropped: Gate[];
};

const losers: Evidence[] = [
  {
    name: "Norwich v QPR 12 @ 1.29",
    result: "FT 1-1",
    candidate: sharp("championship", "lower", "dc", "12", 1.29, { home: 0.38, draw: 0.32, away: 0.3 }),
    dropped: ["value", "draw-league", "draw"],
  },
  {
    name: "Sheffield Utd v Southampton 12 @ 1.31",
    result: "FT 1-1",
    candidate: sharp("championship", "lower", "dc", "12", 1.31, { home: 0.36, draw: 0.29, away: 0.35 }),
    dropped: ["value", "draw-league", "draw"],
  },
  {
    name: "Sassuolo v Napoli 12 @ 1.24",
    result: "FT 0-0",
    candidate: sharp("seriea", "top", "dc", "12", 1.24, { home: 0.18, draw: 0.27, away: 0.55 }),
    dropped: ["value", "draw-league", "draw"],
  },
  {
    name: "Cardiff v Preston 1X @ 1.15",
    result: "FT 0-4",
    candidate: sharp("championship", "lower", "dc", "1X", 1.15, { home: 0.3, draw: 0.28, away: 0.42 }),
    dropped: ["value", "short"],
  },
  {
    name: "Portsmouth v West Ham X2 @ 1.24",
    result: "FT 1-0",
    candidate: sharp("championship", "lower", "dc", "X2", 1.24, { home: 0.34, draw: 0.22, away: 0.44 }),
    dropped: ["value", "away-favourite"],
  },
  {
    name: "Cambridge v Leicester 1H X2 @ 1.26",
    result: "HT 2-0",
    candidate: sharp("league1", "lower", "fh_dc", "X2", 1.26, { home: 0.1, draw: 0.08, away: 0.82 }, false),
    dropped: ["half"],
  },
];

describe("founder slip gates", () => {
  it.each(losers)("drops $name ($result)", (row) => {
    const review = reviewCandidate(row.candidate);
    expect(review.ok).toBe(false);
    expect(review.dropped).toEqual(row.dropped);
  });

  it("keeps a price that matches fair and drops one under it", () => {
    const atFair = sharp("epl", "top", "dc", "1X", 1.25, { home: 0.55, draw: 0.25, away: 0.2 });
    expect(reviewCandidate(atFair).dropped).not.toContain("value");
    const under = sharp("epl", "top", "dc", "1X", 1.24, { home: 0.55, draw: 0.25, away: 0.2 });
    expect(reviewCandidate(under).dropped).toEqual(["value"]);
  });

  it("asks a short price for a 1.03 margin", () => {
    const clears = sharp("epl", "top", "dc", "1X", 1.12, { home: 0.78, draw: 0.14, away: 0.08 });
    expect(reviewCandidate(clears).ok).toBe(true);
    const short = sharp("epl", "top", "dc", "1X", 1.12, { home: 0.76, draw: 0.14, away: 0.1 });
    expect(reviewCandidate(short).dropped).toEqual(["short"]);
  });

  it("keeps a La Liga 12 when the draw is short and the price has value", () => {
    const review = reviewCandidate(sharp("laliga", "top", "dc", "12", 1.31, { home: 0.62, draw: 0.18, away: 0.2 }));
    expect(review.ok).toBe(true);
    expect(review.dropped).toEqual([]);
  });

  it("keeps Middlesbrough 1X at 1.13 because the fair chance clears the short-price margin", () => {
    const review = reviewCandidate(sharp("championship", "lower", "dc", "1X", 1.13, { home: 0.8, draw: 0.15, away: 0.05 }));
    expect(review.ok).toBe(true);
  });

  it("keeps Everton v Liverpool X2 at 1.19 in the Premier League", () => {
    const review = reviewCandidate(sharp("epl", "top", "dc", "X2", 1.19, { home: 0.07, draw: 0.04, away: 0.89 }));
    expect(review.ok).toBe(true);
  });

  it("still blocks a Championship 12 that won, because that league is high-draw", () => {
    const review = reviewCandidate(sharp("championship", "lower", "dc", "12", 1.32, { home: 0.55, draw: 0.18, away: 0.27 }));
    expect(review.dropped).toEqual(["draw-league"]);
  });

  it("blocks 12 when the over 2.5 price says the match is under-heavy", () => {
    const review = reviewCandidate({
      ...sharp("laliga", "top", "dc", "12", 1.31, { home: 0.62, draw: 0.18, away: 0.2 }),
      over25: 0.42,
    });
    expect(review.dropped).toEqual(["low-goals"]);
  });

  it("blocks a ticked 1st-half leg until that market has a model", () => {
    const review = reviewCandidate(sharp("league1", "lower", "fh_dc", "X2", 1.4, { home: 0.1, draw: 0.08, away: 0.82 }, true));
    expect(review.ok).toBe(false);
    expect(review.dropped).toContain("half");
  });

  it("shrinks only the leagues the backtest found overconfident", () => {
    expect(leagueTrust("league2")).toBeLessThan(1);
    expect(leagueTrust("epl")).toBe(1);
    expect(leagueTrust("unknown")).toBe(1);
  });

  it("lets a ticked corners leg through with no fair chance", () => {
    const review = reviewCandidate({
      leagueId: "championship",
      tier: "lower",
      marketKey: "corners_ou",
      side: "other",
      odds: 1.7,
      fairP: null,
      homeP: null,
      drawP: null,
      awayP: null,
      explicit: true,
    });
    expect(review.ok).toBe(true);
  });
});

function sharp(
  leagueId: string,
  tier: Candidate["tier"],
  marketKey: string,
  side: Candidate["side"],
  odds: number,
  probs: { home: number; draw: number; away: number },
  explicit = true,
): Candidate {
  const fair =
    side === "1" || side === "1X"
      ? side === "1"
        ? probs.home
        : probs.home + probs.draw
      : side === "2" || side === "X2"
        ? side === "2"
          ? probs.away
          : probs.away + probs.draw
        : side === "12"
          ? probs.home + probs.away
          : side === "X"
            ? probs.draw
            : null;
  return {
    leagueId,
    tier,
    marketKey,
    side,
    odds,
    fairP: fair,
    homeP: probs.home,
    drawP: probs.draw,
    awayP: probs.away,
    explicit,
  };
}
