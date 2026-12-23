import { describe, expect, it } from "vitest";
import { getAdjacentPhases } from "../phase-navigation";

const phases = [{ id: "bloodbath" }, { id: "day" }, { id: "night" }];

describe("getAdjacentPhases", () => {
  it.each([
    ["bloodbath", null, "day"],
    ["day", "bloodbath", "night"],
    ["night", "day", null],
  ])("finds the neighbours of %s", (id, previous, next) => {
    const adjacent = getAdjacentPhases(phases, id);
    expect(adjacent.previous?.id ?? null).toBe(previous);
    expect(adjacent.next?.id ?? null).toBe(next);
  });

  it.each([null, "unknown"])("has no neighbours for %s", (id) => {
    expect(getAdjacentPhases(phases, id)).toEqual({ previous: null, next: null });
  });
});
