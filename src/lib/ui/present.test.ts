import { describe, expect, it } from "vitest";
import { exampleLegs, EXAMPLE_INITIAL_SLIP } from "@/lib/data/example";
import { lagosDate, lagosTime } from "@/lib/data/time";
import { priceAcca } from "@/lib/math/acca";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatNgn, formatOdds, formatPct, formatPoints } from "@/lib/math/format";
import {
  EMPTY_LIVE_BOARD,
  EMPTY_SLIP_BODY,
  EMPTY_SLIP_TITLE,
  apiCallsLine,
  boardRows,
  isFailedPull,
  oddsStatusLine,
  breakEvenTone,
  groupByLeague,
  homeBlurb,
  lagosHeading,
  positiveEdgeLegs,
  sharpMatchCount,
  stakeFigure,
  teamCode,
} from "./present";

describe("design pack presentation", () => {
  it("builds crest codes the way the mobile pack does", () => {
    expect(teamCode("Man City")).toBe("MCI");
    expect(teamCode("Aston Villa")).toBe("AVI");
    expect(teamCode("Real Madrid")).toBe("RMA");
    expect(teamCode("Arsenal")).toBe("ARS");
    expect(teamCode("PSG")).toBe("PSG");
  });

  it("writes the home date without a comma", () => {
    expect(lagosHeading("2026-11-23T12:00:00Z")).toBe("Monday 23 Nov");
  });

  it("counts matches that have a sharp line, and keeps the example note off the live blurb", () => {
    expect(sharpMatchCount(exampleLegs())).toBe(13);
    expect(sharpMatchCount(exampleLegs(), lagosDate(new Date()))).toBe(11);
    expect(homeBlurb(13, true, "07:00")).toBe("13 matches with a sharp line. First odds pull at 7:00 WAT");
    expect(homeBlurb(4, false, "07:14")).toBe("4 matches with a sharp line. Odds updated 07:14 WAT");
    expect(homeBlurb(0, false, "—")).toBe("0 matches with a sharp line. First odds pull at 7:00 WAT");
    expect(homeBlurb(1, false, null)).toBe("1 match with a sharp line. First odds pull at 7:00 WAT");
  });

  it("stays quiet under API calls left unless the latest pull failed", () => {
    expect(oddsStatusLine({ example: false, failed: false, lastSuccessLabel: "07:00" })).toBeNull();
    expect(isFailedPull("ok")).toBe(false);
    expect(isFailedPull("example")).toBe(false);
    expect(isFailedPull("EXAMPLE data. Not a live pull.")).toBe(false);
    const lagosSeven = lagosTime("2026-11-23T06:00:00Z");
    expect(lagosSeven).toBe("07:00");
    expect(oddsStatusLine({ example: false, failed: true, lastSuccessLabel: lagosSeven })).toBe(
      "Couldn't refresh the odds. Showing the 07:00 pull.",
    );
    expect(isFailedPull("error")).toBe(true);
    expect(isFailedPull("rate_limited")).toBe(true);
    expect(oddsStatusLine({ example: false, failed: true, lastSuccessLabel: null })).toBe("Couldn't refresh the odds yet.");
    expect(oddsStatusLine({ example: false, failed: true, lastSuccessLabel: "EXAMPLE data. Not a live pull." })).toBe(
      "Couldn't refresh the odds yet.",
    );
    expect(oddsStatusLine({ example: false, failed: true, lastSuccessLabel: "The Odds API returned 429." })).toBe(
      "Couldn't refresh the odds yet.",
    );
    expect(oddsStatusLine({ example: true, failed: true, lastSuccessLabel: null })).toBeNull();
    expect(oddsStatusLine({ example: true, failed: false, lastSuccessLabel: "07:00" })).toBeNull();
  });

  it("shows API calls left, and the first-pull line only when the live board is empty", () => {
    expect(apiCallsLine({ remaining: 312, budget: 500, updatedLabel: "07:00" }, false)).toBe(
      "Odds updated 07:00 WAT · 312 of 500 API calls left",
    );
    expect(apiCallsLine({ remaining: null, budget: 500, updatedLabel: "—" }, true)).toBe(EMPTY_LIVE_BOARD);
    expect(EMPTY_LIVE_BOARD).toBe("First odds pull at 7:00 AM WAT");
    expect(`${EMPTY_SLIP_TITLE}. ${EMPTY_SLIP_BODY}`).toMatch(/^No legs yet\. Add picks from the board/);
  });

  it("paints the break-even bar green past the tick and red when short", () => {
    expect(breakEvenTone(new Decimal("0.680"), new Decimal("0.642"))).toBe("pos");
    expect(breakEvenTone(new Decimal("0.412"), new Decimal("0.425"))).toBe("neg");
    expect(breakEvenTone(null, new Decimal("0.425"))).toBe("none");
  });

  it("uses an em dash for an empty or blocked stake, and whole naira otherwise", () => {
    expect(stakeFigure({ legs: 0, sameMatch: false, combined: false, suggestion: new Decimal(0) })).toBe("—");
    expect(stakeFigure({ legs: 4, sameMatch: true, combined: true, suggestion: new Decimal(0) })).toBe("—");
    expect(stakeFigure({ legs: 10, sameMatch: false, combined: true, suggestion: new Decimal(0) })).toBe("₦0");
    expect(stakeFigure({ legs: 5, sameMatch: false, combined: true, suggestion: new Decimal("1348.6") })).toBe(formatNgn("1348.6"));
    expect(stakeFigure({ legs: 5, sameMatch: false, combined: true, suggestion: new Decimal("1348.6") })).not.toContain(".");
  });

  it("orders the example board by edge inside each league, Newcastle first", () => {
    const today = lagosDate(new Date());
    const rows = boardRows(exampleLegs(), {
      dayKey: today,
      chip: "all",
      query: "",
      minSharp: false,
      chanceOf: (leg) => leg.sharpP,
      edgeOf: (leg) => (leg.bookieOdds && leg.sharpP ? edgePoints(leg.sharpP, leg.bookieOdds) : null),
    });
    const groups = groupByLeague(rows);
    expect(groups[0]?.league).toBe("Premier League");
    expect(groups[0]?.legs[0]?.home).toBe("Newcastle");
    expect(groups.map((group) => group.league)).toEqual(["Premier League", "La Liga", "Bundesliga", "Serie A", "Ligue 1"]);
    expect(rows.some((leg) => leg.pick === "Man City or draw")).toBe(false);
    const doubles = boardRows(exampleLegs(), {
      dayKey: today,
      chip: "double_chance",
      query: "fulham",
      minSharp: false,
      chanceOf: (leg) => leg.sharpP,
      edgeOf: () => null,
    });
    expect(doubles.map((leg) => leg.pick)).toContain("Man City or draw");
  });

  it("builds the five-leg positive ticket shown on the home paper slip", () => {
    const today = lagosDate(new Date());
    const picked = positiveEdgeLegs(exampleLegs(), today, (leg) => leg.bookieOdds, (leg) => leg.sharpP);
    expect(picked.map((leg) => leg.id)).toEqual(EXAMPLE_INITIAL_SLIP);
    const ticket = priceAcca(picked.map((leg) => ({ id: leg.id, fixtureId: leg.fixtureId, odds: leg.bookieOdds, modelP: leg.sharpP })));
    expect(formatOdds(ticket.combinedOdds!)).toBe("1.56");
    expect(formatPct(ticket.modelHitRate!, 1)).toBe("68.0%");
    expect(formatPct(ticket.breakEvenP!, 1)).toBe("64.2%");
    expect(formatPoints(ticket.expectedReturn!.mul(100))).toBe("+6.0");
    expect(breakEvenTone(ticket.modelHitRate, ticket.breakEvenP)).toBe("pos");
  });
});
