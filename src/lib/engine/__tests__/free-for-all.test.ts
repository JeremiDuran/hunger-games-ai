import { describe, expect, it } from "vitest";
import { createInitialBiometrics } from "../biometrics";
import { resolveFreeForAll } from "../phases/free-for-all";
import { createPRNG } from "../prng";
import type { EngineTribute } from "../types";

const FIGHT_COUNT = 2000;

function createTribute(index: number): EngineTribute {
  return {
    id: `t-${index}`,
    gameId: "game-1",
    name: `Tribute ${index}`,
    district: index + 1,
    gender: "female",
    personality: "",
    physicalAspect: "",
    avatarUrl: null,
    status: "alive",
    killCount: 0,
    biometrics: createInitialBiometrics(),
    inventory: [],
    deathPhaseId: null,
    placement: null,
  };
}

function fightMany(tributeCount: number) {
  const tributes = Array.from({ length: tributeCount }, (_, index) => createTribute(index));
  return Array.from({ length: FIGHT_COUNT }, (_, index) =>
    resolveFreeForAll(tributes, { prng: createPRNG(`ffa-${index}`), lethality: "high_bloodbath", livingCount: 24 })
  );
}

describe.each([3, 4])("free-for-all of %i tributes", (tributeCount) => {
  const fights = fightMany(tributeCount);

  it("can end with any number of deaths, from none to everyone", () => {
    const deathCounts = new Set(fights.map(({ victimIds }) => victimIds.length));
    expect([...deathCounts].sort()).toEqual(Array.from({ length: tributeCount + 1 }, (_, count) => count));
  });

  it("makes everyone fight, unless the others have killed each other first", () => {
    for (const { stateDeltas, victimIds } of fights) {
      const idle = Object.values(stateDeltas).filter(({ fightResult }) => !fightResult);
      expect(idle.length).toBeLessThanOrEqual(1);
      if (idle.length === 1) expect(victimIds.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("counts every kill for the one who did it", () => {
    for (const { stateDeltas, updatedTributes, victimIds } of fights) {
      expect(updatedTributes.filter(({ status }) => status === "dead").map(({ id }) => id).sort()).toEqual([...victimIds].sort());
      for (const { id, killCount } of updatedTributes) {
        expect(killCount).toBe(Object.values(stateDeltas).filter(({ killerId }) => killerId === id).length);
      }
    }
  });

  it("names everyone in the summary", () => {
    for (const { narrativeNotes, updatedTributes } of fights) {
      for (const { name } of updatedTributes) expect(narrativeNotes).toContain(name);
    }
  });
});
