import { describe, expect, it } from "vitest";
import { trashDaysLeft } from "../trash";

const deletedAt = new Date("2026-12-01T12:00:00Z");

describe("trashDaysLeft", () => {
  it.each([
    ["just now", "2026-12-01T12:00:00Z", 30],
    ["with the server clock slightly behind", "2026-12-01T11:59:58Z", 30],
    ["half a day ago", "2026-12-02T00:00:00Z", 30],
    ["just over a day ago", "2026-12-02T12:00:01Z", 29],
    ["on its last day", "2026-12-31T11:00:00Z", 1],
    ["after the limit, before the daily clean-up", "2026-12-31T20:00:00Z", 0],
  ])("trashed %s", (_label, now, expected) => {
    expect(trashDaysLeft(deletedAt, new Date(now))).toBe(expected);
  });
});
