import { describe, expect, it } from "vitest";
import { losesAbout, product, runningProducts, withoutWeakest } from "./chance";

describe("slip win chance", () => {
  const sharp = [0.9, 0.88, 0.85, 0.84, 0.78, 0.77];

  it("multiplies the de-vigged chances down to 34%", () => {
    expect(product(sharp)).toBeCloseTo(0.3396, 3);
    const running = runningProducts(sharp).map((value) => Math.round(value * 100));
    expect(running).toEqual([90, 79, 67, 57, 44, 34]);
  });

  it("says what remains after the two weakest legs", () => {
    expect(withoutWeakest(sharp, 2)).toBeCloseTo(0.5655, 3);
    expect(losesAbout(product(sharp))).toBe("This slip loses about 2 times in 3.");
  });
});
