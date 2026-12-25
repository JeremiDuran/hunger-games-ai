import { describe, expect, it } from "vitest";
import { estimateGameCredits } from "../credits";

describe("estimateGameCredits", () => {
  // Averages and 99th percentiles of 200 to 400 simulated games per size.
  it.each([
    [12, 26, 45],
    [24, 62, 86],
    [36, 98, 131],
    [48, 132, 177],
  ])("stays close to the simulated games with %i tributes", (tributes, average, percentile99) => {
    const { usual, high } = estimateGameCredits(tributes, "standard");
    expect(Math.abs(usual - average)).toBeLessThanOrEqual(5);
    expect(Math.abs(high - percentile99)).toBeLessThanOrEqual(6);
  });

  it("follows the price of the narrator", () => {
    expect(estimateGameCredits(24, "standard")).toEqual({ usual: 60, high: 90 });
    expect(estimateGameCredits(24, "premium")).toEqual({ usual: 245, high: 355 });
  });
});
