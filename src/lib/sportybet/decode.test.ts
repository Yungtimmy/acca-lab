import { describe, expect, it } from "vitest";
import { parseShareCode } from "./decode";

const payload = {
  bizCode: 10000,
  data: {
    shareCode: "58CFLYL",
    outcomes: [
      {
        homeTeamName: "Sheffield United",
        awayTeamName: "West Ham",
        estimateStartTime: 1796000000000,
        categoryName: "England",
        tournamentName: "Championship",
        markets: [
          { desc: "Double Chance", outcomes: [{ desc: "Home or Draw", odds: "1.42", isActive: 1 }] },
        ],
      },
      {
        homeTeamName: "Freiburg",
        awayTeamName: "Celta Vigo",
        estimateStartTime: 1795900000000,
        markets: [{ desc: "1X2", outcomes: [{ desc: "Away", odds: 3.1, isActive: 1 }] }],
      },
    ],
  },
};

describe("parseShareCode", () => {
  it("reads each leg with its market, pick, price and kickoff", () => {
    const parsed = parseShareCode(payload);
    expect("legs" in parsed).toBe(true);
    if (!("legs" in parsed)) return;
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({
      home: "Freiburg",
      away: "Celta Vigo",
      market: "1X2",
      pick: "Away",
      odds: "3.1",
    });
    expect(parsed.legs[1]).toMatchObject({
      market: "Double Chance",
      pick: "Home or Draw",
      odds: "1.42",
      competition: "England · Championship",
    });
  });

  it("sorts legs by kickoff", () => {
    const parsed = parseShareCode(payload);
    if (!("legs" in parsed)) throw new Error("expected legs");
    expect(parsed.legs.map((leg) => leg.home)).toEqual(["Freiburg", "Sheffield United"]);
  });

  it("passes SportyBet's own message through for a bad code", () => {
    const parsed = parseShareCode({ bizCode: 19000, message: "The code is invalid." });
    expect(parsed).toEqual({ error: "The code is invalid." });
  });

  it("refuses a code with no usable legs", () => {
    const parsed = parseShareCode({ bizCode: 10000, data: { outcomes: [] } });
    expect("error" in parsed).toBe(true);
  });

  it("skips rows with no market or team names", () => {
    const parsed = parseShareCode({
      bizCode: 10000,
      data: { outcomes: [{ homeTeamName: "A", awayTeamName: "B" }, { markets: [{ desc: "1X2", outcomes: [{ desc: "Home" }] }] }] },
    });
    expect("error" in parsed).toBe(true);
  });
});
