import { describe, expect, it } from "vitest";
import { isAffected } from "../advisory-ranges";

describe("isAffected", () => {
  it.each([
    [">= 16.0.0, <= 16.5.1", "16.5.2", { "15.9.9": false, "16.0.0": true, "16.5.1": true, "16.5.2": false }],
    ["<4.9.1", "4.9.1", { "4.9.0": true, "4.9.1": false }],
    ["= 1.2.3", null, { "1.2.3": true, "1.2.4": false }],
    // The rest are forms that Next.js advisories really use.
    [">= 16.0.0 < 16.3.?", "16.3.?", { "16.3.4": true, "16.5.3": false }],
    [">= 16.0.0", "16.3.?", { "15.5.0": false, "16.3.4": true, "16.5.3": false }],
    [">=9.5.0", "16.1.7, 15.5.13", { "15.5.12": true, "16.1.6": true, "16.5.3": false }],
    [">=15, >=16", "v16.0.7, v15.2.6, v15.1.9, 16.1.0-canary.12", { "15.2.0": true, "16.0.6": true, "16.5.3": false }],
  ])("reads %s, fixed in %s", (range, patched, expected) => {
    const actual = Object.fromEntries(
      Object.keys(expected).map((version) => [version, isAffected(version, range, patched)])
    );
    expect(actual).toEqual(expected);
  });

  it("warns when it cannot tell", () => {
    expect(isAffected("16.5.3", "all versions", null)).toBe(true);
    expect(isAffected("16.5.3", "<= 16.x", null)).toBe(true);
    expect(isAffected("16.5.3", ">= 16.0.0", null)).toBe(true);
    expect(isAffected("16.5.3", ">= 16.0.0", "soon")).toBe(true);
  });
});
