import { describe, it, expect } from "vitest";
import { createPRNG } from "../prng";
import { NightPhaseResolver } from "../phases/night";
import { EngineTribute, EngineGameSettings, EngineAlliance } from "../types";
import { createInitialBiometrics } from "../biometrics";
import { DEFAULT_RULES_STATE } from "@/lib/schemas/setup";

function createMockTribute(id: string, district: number, overrides: Partial<EngineTribute> = {}): EngineTribute {
  return {
    id,
    gameId: "game-test-1",
    name: `Tribute ${id}`,
    district,
    gender: "male",
    personality: "Stoic",
    physicalAspect: "Strong",
    avatarUrl: null,
    status: "alive",
    killCount: 0,
    biometrics: createInitialBiometrics(),
    inventory: [],
    deathPhaseId: null,
    placement: null,
    ...overrides,
  };
}

describe("Night Phase Resolver (Camps, Exposure, Betrayals)", () => {
  const resolver = new NightPhaseResolver();
  const defaultSettings: EngineGameSettings = {
    ...DEFAULT_RULES_STATE,
    enableBloodbath: true,
    enableMuttations: true,
    enableDisasters: true,
    enableSponsorDrops: true,
  };

  it("recovers sanity in allied encampments and protects allies from cold exposure", () => {
    const prng = createPRNG(101);
    const t1 = createMockTribute("t1", 12, { biometrics: { survival: 50, sanity: 40, physicalTag: "unscathed", mentalTag: "anxious" } });
    const t2 = createMockTribute("t2", 12, { biometrics: { survival: 50, sanity: 40, physicalTag: "unscathed", mentalTag: "anxious" } });

    const alliance: EngineAlliance = {
      id: "all-12",
      gameId: "game-1",
      tributeIds: ["t1", "t2"],
      status: "active",
      formedPhaseId: null,
      dissolvedPhaseId: null,
      betrayedByTributeId: null,
    };

    const t3 = createMockTribute("t3", 1);
    const t4 = createMockTribute("t4", 2);
    const t5 = createMockTribute("t5", 3);
    const t6 = createMockTribute("t6", 4);

    const allMap = new Map([
      ["t1", t1],
      ["t2", t2],
      ["t3", t3],
      ["t4", t4],
      ["t5", t5],
      ["t6", t6],
    ]);
    const allianceMap = new Map([["all-12", alliance]]);

    const result = resolver.resolvePhase({
      gameId: "game-1",
      dayNumber: 1,
      phaseType: "night",
      phaseOrder: 3,
      aliveTributes: [t1, t2, t3, t4, t5, t6],
      allTributes: allMap,
      alliances: allianceMap,
      settings: defaultSettings,
      prng,
      arenaName: "Cold Arena",
      arenaDescription: "Sub-zero tundra.",
    });

    const up1 = result.updatedTributes.get("t1")!;
    const up2 = result.updatedTributes.get("t2")!;

    expect(up1.biometrics.sanity).toBeGreaterThan(40);
    expect(up2.biometrics.sanity).toBeGreaterThan(40);
    expect(up1.biometrics.survival).toBe(50); // Protected from cold
  });

  /** One night of 12 lone tributes with something of every kind in their packs. */
  function playLoneNight(seed: number, arena = { arenaName: "Caldera", arenaDescription: "Basalt over rising lava." }) {
    const inventory: EngineTribute["inventory"] = [
      { id: "med", name: "Salve", category: "medical", tier: "common", durability: 1 },
      { id: "food", name: "Dried Fish", category: "sustenance", tier: "common", durability: 1 },
    ];
    const tributes = Array.from({ length: 12 }, (_, i) =>
      createMockTribute(`t-${i}`, i + 1, {
        biometrics: { survival: 60, sanity: 50, physicalTag: "scratched", mentalTag: "anxious" },
        inventory: i % 3 === 0 ? inventory : [],
      })
    );
    const result = resolver.resolvePhase({
      gameId: "game-1",
      dayNumber: 1,
      phaseType: "night",
      phaseOrder: 3,
      aliveTributes: tributes,
      allTributes: new Map(tributes.map((tribute) => [tribute.id, tribute])),
      alliances: new Map(),
      settings: { ...defaultSettings, enableMuttations: false },
      prng: createPRNG(seed),
      ...arena,
    });
    return result.events;
  }

  const nights = Array.from({ length: 40 }, (_, seed) => playLoneNight(seed));

  it("does not give everyone the same night", () => {
    for (const events of nights) {
      const stories = events.map(({ thematicContext }) =>
        `${thematicContext?.locationDescription} ${thematicContext?.outcomeSummary}`.replaceAll(/Tribute t-\d+/g, "X")
      );
      const mostCommon = Math.max(...stories.map((story) => stories.filter((other) => other === story).length));
      expect(mostCommon).toBeLessThanOrEqual(2);
    }
  });

  it("fits the dangers of the night to the arena", () => {
    const tellAll = (events: ReturnType<typeof playLoneNight>) =>
      events.map(({ thematicContext }) => thematicContext?.outcomeSummary).join(" ");

    expect(nights.map(tellAll).join(" ")).toContain("the heat that rose off the lava");
    expect(nights.map(tellAll).join(" ")).not.toMatch(/freez|froze|hypothermia/);

    const icy = { arenaName: "Glacier", arenaDescription: "Snow and ice." };
    expect(tellAll(Array.from({ length: 5 }, (_, seed) => playLoneNight(seed, icy)).flat())).toContain("the freezing wind");
  });

  it("lets a tribute die only from the night itself, a hazard or an ambush", () => {
    const deaths = nights.flat().filter((event) => event.victimIds?.length);
    expect(deaths.length).toBeGreaterThan(0);
    for (const event of deaths) {
      expect(["hazard", "combat"]).toContain(event.eventCategory);
      expect(event.killerIds?.length ?? 0).toBe(event.eventCategory === "combat" ? 1 : 0);
    }
  });
});
