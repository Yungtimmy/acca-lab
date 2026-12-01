import { describe, expect, it } from "vitest";
import { lagosDate } from "./time";
import { BOARD_LOAD_ERROR, SLIPS_LOAD_ERROR, boardRange, gamesWithinLookahead, planOddsPulls, resolveSlips } from "./schedule";

describe("match days, budget, and live slip lists", () => {
  it("covers seven Lagos days", () => {
    const range = boardRange(new Date("2026-11-23T06:00:00Z"));
    expect(lagosDate(range.from)).toBe("2026-11-23");
    expect(lagosDate(range.to)).toBe("2026-11-29");
  });

  it("pulls a league when a game starts inside the 7-day board", () => {
    const now = new Date("2026-11-23T06:00:00Z");
    expect(gamesWithinLookahead([{ commence_time: "2026-11-24T20:00:00Z" }], now)).toBe(true);
    expect(gamesWithinLookahead([{ commence_time: "2026-11-26T20:00:00Z" }], now)).toBe(true);
    expect(gamesWithinLookahead([{ commence_time: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString() }], now)).toBe(true);
    expect(gamesWithinLookahead([{ commence_time: "2026-12-02T20:00:00Z" }], now)).toBe(false);
    expect(gamesWithinLookahead([], now)).toBe(false);
  });

  it("pulls lower leagues first and stops before the month passes 450 credits", () => {
    const open = planOddsPulls(
      [
        { id: "epl", tier: "top", inWindow: true },
        { id: "championship", tier: "lower", inWindow: true },
        { id: "ucl", tier: "europe", inWindow: false },
        { id: "uel", tier: "europe", inWindow: true },
      ],
      { used: 0, remaining: 500 },
    );
    expect(open.map((item) => item.id)).toEqual(["championship", "epl", "uel"]);
    expect(open.every((item) => item.markets === "h2h,spreads,totals")).toBe(true);

    const tight = planOddsPulls(
      [
        { id: "championship", tier: "lower", inWindow: true },
        { id: "epl", tier: "top", inWindow: true },
      ],
      { used: 300, remaining: 200 },
    );
    expect(tight).toEqual([
      { id: "championship", markets: "h2h,spreads,totals", cost: 3 },
      { id: "epl", markets: "h2h", cost: 1 },
    ]);

    const stopped = planOddsPulls(
      [
        { id: "championship", tier: "lower", inWindow: true },
        { id: "epl", tier: "top", inWindow: true },
      ],
      { used: 449, remaining: 51 },
    );
    expect(stopped).toEqual([{ id: "championship", markets: "h2h", cost: 1 }]);
  });

  it("hides example slips in live mode and never falls back to them after an error", () => {
    const rows = [
      { id: "seed", example: true },
      { id: "real", example: false },
    ];
    const sample = [{ id: "sample", example: true }];
    expect(resolveSlips(rows, { live: true, failed: false }, sample)).toEqual({
      example: false,
      slips: [{ id: "real", example: false }],
      note: null,
    });
    expect(resolveSlips([], { live: true, failed: false }, sample)).toEqual({ example: false, slips: [], note: null });
    expect(resolveSlips([], { live: true, failed: true }, sample)).toEqual({
      example: false,
      slips: [],
      note: SLIPS_LOAD_ERROR,
    });
    expect(resolveSlips([], { live: false, failed: false }, sample).slips).toEqual(sample);
    expect(resolveSlips([], { live: false, failed: true }, sample).example).toBe(true);
    expect(BOARD_LOAD_ERROR).toBe("Couldn't load the board.");
  });
});
