import { describe, expect, it } from "vitest";
import { DC_FACTS, DC_LOADED, DC_SHARE, dcSideFromIds, isShareDc } from "./ids";

describe("Double Chance ids", () => {
  it("reads facts-centre market 10 as 1X, 12, and X2", () => {
    expect(DC_FACTS["1X"]).toEqual({ marketId: "10", outcomeId: "9" });
    expect(DC_FACTS["12"]).toEqual({ marketId: "10", outcomeId: "10" });
    expect(DC_FACTS["X2"]).toEqual({ marketId: "10", outcomeId: "11" });
    expect(dcSideFromIds("10", "9")).toBe("1X");
    expect(dcSideFromIds("10", "10")).toBe("12");
    expect(dcSideFromIds("10", "11")).toBe("X2");
  });

  it("books a share with the facts-centre ids, and still recognises a loaded code", () => {
    expect(DC_SHARE).toEqual(DC_FACTS);
    expect(DC_LOADED["1X"]).toEqual({ marketId: "11", outcomeId: "4" });
    expect(DC_LOADED["12"]).toEqual({ marketId: "11", outcomeId: "5" });
    expect(DC_LOADED["X2"]).toEqual({ marketId: "11", outcomeId: "6" });
    expect(dcSideFromIds("11", "4")).toBe("1X");
    expect(dcSideFromIds("11", "5")).toBe("12");
    expect(dcSideFromIds("11", "6")).toBe("X2");
    expect(isShareDc("10", "9")).toBe(true);
    expect(isShareDc("11", "4")).toBe(false);
  });
});
