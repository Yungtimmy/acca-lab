import { describe, expect, it } from "vitest";
import { DC_FACTS, DC_SHARE, dcSideFromIds, isShareDc } from "./ids";

describe("Double Chance ids", () => {
  it("uses facts-centre market 10 for 1X, 12, and X2", () => {
    expect(DC_FACTS["1X"]).toEqual({ marketId: "10", outcomeId: "9" });
    expect(DC_FACTS["12"]).toEqual({ marketId: "10", outcomeId: "10" });
    expect(DC_FACTS["X2"]).toEqual({ marketId: "10", outcomeId: "11" });
    expect(DC_SHARE).toEqual(DC_FACTS);
    expect(dcSideFromIds("10", "9")).toBe("1X");
    expect(dcSideFromIds("10", "10")).toBe("12");
    expect(dcSideFromIds("10", "11")).toBe("X2");
    expect(isShareDc("10", "9")).toBe(true);
  });

  it("does not treat market 11 outcomes as Double Chance", () => {
    expect(dcSideFromIds("11", "4")).toBeNull();
    expect(dcSideFromIds("11", "5")).toBeNull();
    expect(dcSideFromIds("11", "6")).toBeNull();
    expect(isShareDc("11", "4")).toBe(false);
  });
});
