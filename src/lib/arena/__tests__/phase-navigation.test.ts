import { describe, expect, it } from "vitest";
import { buildArenaSteps, getAdjacentSteps, getFallen } from "../phase-navigation";

const phase = (id: string, dayNumber: number, fallenIds: string[] = []) => ({
  id,
  day_number: dayNumber,
  fallen_tribute_ids: fallenIds,
});

describe("getAdjacentSteps", () => {
  const steps = [{ id: "bloodbath" }, { id: "day" }, { id: "night" }];

  it.each([
    ["bloodbath", null, "day"],
    ["day", "bloodbath", "night"],
    ["night", "day", null],
  ])("finds the neighbours of %s", (id, previous, next) => {
    const adjacent = getAdjacentSteps(steps, id);
    expect(adjacent.previous?.id ?? null).toBe(previous);
    expect(adjacent.next?.id ?? null).toBe(next);
  });

  it.each([null, "unknown"])("has no neighbours for %s", (id) => {
    expect(getAdjacentSteps(steps, id)).toEqual({ previous: null, next: null });
  });
});

describe("buildArenaSteps", () => {
  const phases = [
    phase("bloodbath", 0, ["t1"]),
    phase("day-1", 1),
    phase("night-1", 1, ["t2"]),
    phase("feast-2", 2, ["t3"]),
    phase("cataclysm-2", 2, ["t4"]),
  ];

  it("shows the fallen between a night and the next morning", () => {
    expect(buildArenaSteps(phases, true).map(({ id }) => id)).toEqual([
      "bloodbath",
      "day-1",
      "night-1",
      "night-1-fallen",
      "feast-2",
      "cataclysm-2",
      "cataclysm-2-fallen",
    ]);
  });

  it("lists every death once, also when a cataclysm takes the place of the night", () => {
    const fallen = buildArenaSteps(phases, true).flatMap((step) => (step.kind === "fallen" ? [getFallen(step.since)] : []));
    expect(fallen.map((deaths) => deaths.map(({ tributeId }) => tributeId))).toEqual([["t1", "t2"], ["t3", "t4"]]);
  });

  it("waits with the latest night until the player has read it", () => {
    expect(buildArenaSteps(phases, false).at(-1)?.id).toBe("cataclysm-2");
  });

  it("starts with the first night in a game without a bloodbath", () => {
    const ids = buildArenaSteps([phase("day-1", 1), phase("night-1", 1)], true).map(({ id }) => id);
    expect(ids).toEqual(["day-1", "night-1", "night-1-fallen"]);
  });
});

describe("getFallen", () => {
  it("names the killer or the threat", () => {
    const night = {
      ...phase("night-1", 1, ["t1", "t2", "t3"]),
      game_phase_events: [
        { victim_ids: ["t1"], state_delta: { t1: { killerId: "t9" } }, thematic_context: null },
        { victim_ids: ["t2"], state_delta: { t2: {} }, thematic_context: { npcName: "Lava Hound" } },
        { victim_ids: ["t3"], state_delta: { t3: {} }, thematic_context: { hazardName: "Ash storm" } },
      ],
    };
    expect(getFallen([night])).toEqual([
      { tributeId: "t1", phase: night, killerId: "t9", threatName: null },
      { tributeId: "t2", phase: night, killerId: null, threatName: "Lava Hound" },
      { tributeId: "t3", phase: night, killerId: null, threatName: "Ash storm" },
    ]);
  });
});
