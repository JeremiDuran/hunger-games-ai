import { describe, expect, it } from "vitest";
import { estimateGameCredits } from "../credits";

describe("estimateGameCredits", () => {
  // Averages and 99th percentiles of 200 to 500 simulated games per size.
  it.each([
    [12, 29, 50],
    [24, 68, 100],
    [36, 107, 149],
    [48, 143, 190],
  ])("stays close to the simulated games with %i tributes", (tributes, average, percentile99) => {
    const { usual, high } = estimateGameCredits(tributes, "standard");
    expect(Math.abs(usual - average)).toBeLessThanOrEqual(5);
    expect(Math.abs(high - percentile99)).toBeLessThanOrEqual(6);
  });

  it("follows the price of the narrator", () => {
    expect(estimateGameCredits(24, "standard")).toEqual({ usual: 70, high: 100 });
    expect(estimateGameCredits(24, "premium")).toEqual({ usual: 270, high: 395 });
  });
});
