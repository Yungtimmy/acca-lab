import { describe, expect, it } from "vitest";
import { gradeLeg, hitRateBySide } from "./results";

describe("build result settlement", () => {
  it("grades the founder doubles from the full-time score", () => {
    expect(gradeLeg({ marketKey: "dc", outcomeId: "10", specifier: null }, { home: 1, away: 1 })).toBe("lost");
    expect(gradeLeg({ marketKey: "dc", outcomeId: "9", specifier: null }, { home: 0, away: 4 })).toBe("lost");
    expect(gradeLeg({ marketKey: "dc", outcomeId: "11", specifier: null }, { home: 1, away: 0 })).toBe("lost");
    expect(gradeLeg({ marketKey: "dc", outcomeId: "10", specifier: null }, { home: 2, away: 1 })).toBe("won");
    expect(gradeLeg({ marketKey: "dc", outcomeId: "9", specifier: null }, { home: 1, away: 0 })).toBe("won");
  });

  it("uses the half-time score for a 1st-half double chance", () => {
    expect(
      gradeLeg({ marketKey: "fh_dc", outcomeId: "11", specifier: null }, { home: 2, away: 1, htHome: 2, htAway: 0 }),
    ).toBe("lost");
    expect(gradeLeg({ marketKey: "fh_dc", outcomeId: "11", specifier: null }, { home: 2, away: 1, htHome: null, htAway: null })).toBe(
      "pending",
    );
  });

  it("groups settled legs by the side the gate cares about", () => {
    const rates = hitRateBySide([
      { side: "12", result: "lost" },
      { side: "12", result: "won" },
      { side: "12", result: "pending" },
      { side: "1X", result: "won" },
    ]);
    expect(rates["12"]).toEqual({ settled: 2, won: 1, hitRate: "0.500" });
    expect(rates["1X"]).toEqual({ settled: 1, won: 1, hitRate: "1.000" });
  });
});
