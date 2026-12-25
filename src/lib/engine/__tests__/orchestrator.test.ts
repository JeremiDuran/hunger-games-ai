import { describe, it, expect, vi } from "vitest";
import { advanceGamePhase, assertOneEventPerTribute } from "../orchestrator";
import { getPhaseResolver } from "../phases";
import { EngineEventOutcome, EngineGameState, EngineTribute } from "../types";
import { createInitialBiometrics } from "../biometrics";
import { DEFAULT_RULES_STATE, toGameDbPayload } from "@/lib/schemas/setup";
import { TEST_ARENA, TEST_TRIBUTES } from "@/test/game-fixtures";
import { dbGameStateToEngine, deriveGameSeed, initializeEngineRoster } from "../adapters";
import { bootstrapInitialAlliances } from "../alliances";
import { STALEMATE_PHASE_ORDER } from "../constants";
import { createPRNG } from "../prng";

function createMockGameState(overrides: Partial<EngineGameState> = {}, count = 8): EngineGameState {
  const tributes = new Map<string, EngineTribute>();
  for (let i = 1; i <= count; i++) {
    const district = Math.ceil(i / 2);
    tributes.set(`t-${i}`, {
      id: `t-${i}`,
      gameId: "game-orch-test",
      name: `Tribute ${i}`,
      district,
      gender: i % 2 === 0 ? "female" : "male",
      personality: "Tactical",
      physicalAspect: "Prime",
      avatarUrl: null,
      status: "alive",
      killCount: 0,
      biometrics: createInitialBiometrics(),
      inventory: [],
      deathPhaseId: null,
      placement: null,
    });
  }

  return {
    gameId: "game-orch-test",
    title: "The 74th Hunger Games",
    arenaName: "Arena of Doom",
    arenaDescription: "Dangerous woods.",
    currentDay: 0,
    currentPhaseType: "bloodbath",
    phaseOrder: 0,
    status: "in_progress",
    winnerIds: null,
    tributes,
    alliances: new Map(),
    settings: {
      ...DEFAULT_RULES_STATE,
      enableBloodbath: true,
      enableMuttations: true,
      enableDisasters: true,
      enableSponsorDrops: true,
      combatLethality: "high_bloodbath",
    },
    seed: 555,
    ...overrides,
  };
}

describe("Engine Phase Orchestrator & State Machine", () => {
  it("executes the Bloodbath at Day 0 when enableBloodbath is true and produces a valid UUID phaseId", () => {
    const state = createMockGameState();
    const { phaseResult, nextGameState } = advanceGamePhase({ gameState: state });

    expect(phaseResult.phaseType).toBe("bloodbath");
    expect(phaseResult.dayNumber).toBe(0);
    expect(phaseResult.phaseOrder).toBe(1);
    expect(nextGameState.currentPhaseType).toBe("bloodbath");

    // Check UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(uuidRegex.test(phaseResult.phaseId)).toBe(true);
  });

  it("bypasses Bloodbath and starts directly at Day 1 Day Phase when enableBloodbath is false", () => {
    const state = createMockGameState({
      settings: {
        ...DEFAULT_RULES_STATE,
        enableBloodbath: false,
        enableMuttations: true,
        enableDisasters: true,
        enableSponsorDrops: true,
      },
    });

    const { phaseResult, nextGameState } = advanceGamePhase({ gameState: state });

    expect(phaseResult.phaseType).toBe("day");
    expect(phaseResult.dayNumber).toBe(1);
    expect(phaseResult.phaseOrder).toBe(1);
    expect(nextGameState.currentPhaseType).toBe("day");
    expect(nextGameState.currentDay).toBe(1);
  });

  it("simulates a full match from start to finish until a Victor is crowned with valid placements", () => {
    let state = createMockGameState({}, 6);
    let iterations = 0;
    const maxIterations = 30;

    while (state.status !== "finished" && iterations < maxIterations) {
      iterations++;
      const { nextGameState } = advanceGamePhase({ gameState: state });
      state = nextGameState;
    }

    expect(state.status).toBe("finished");
    expect(state.winnerIds).toBeDefined();
    expect(iterations).toBeLessThan(maxIterations);

    // Verify all tributes have non-null placements >= 1
    for (const tribute of state.tributes.values()) {
      expect(tribute.placement).toBeGreaterThanOrEqual(1);
    }
  });

  it("triggers District Duo Twist victory when 2 tributes of the same district remain alive", () => {
    const d12PartnerA: EngineTribute = {
      id: "katniss",
      gameId: "game-duo",
      name: "Katniss",
      district: 12,
      gender: "female",
      personality: "Archer",
      physicalAspect: "Lean",
      avatarUrl: null,
      status: "alive",
      killCount: 2,
      biometrics: createInitialBiometrics(),
      inventory: [],
      deathPhaseId: null,
      placement: null,
    };

    const d12PartnerB: EngineTribute = {
      id: "peeta",
      gameId: "game-duo",
      name: "Peeta",
      district: 12,
      gender: "male",
      personality: "Baker",
      physicalAspect: "Sturdy",
      avatarUrl: null,
      status: "alive",
      killCount: 1,
      biometrics: createInitialBiometrics(),
      inventory: [],
      deathPhaseId: null,
      placement: null,
    };

    const cato: EngineTribute = {
      ...d12PartnerB,
      id: "cato",
      name: "Cato",
      district: 2,
      biometrics: { ...createInitialBiometrics(), survival: 5 },
    };

    const tributes = new Map([d12PartnerA, d12PartnerB, cato].map((tribute) => [tribute.id, tribute]));

    const state: EngineGameState = {
      gameId: "game-duo",
      title: "The 74th Hunger Games",
      arenaName: "Arena",
      arenaDescription: "Woods.",
      currentDay: 5,
      currentPhaseType: "night",
      phaseOrder: 10,
      status: "in_progress",
      winnerIds: null,
      tributes,
      alliances: new Map(),
      settings: {
        ...DEFAULT_RULES_STATE,
        enableBloodbath: true,
        enableMuttations: true,
        enableDisasters: true,
        enableSponsorDrops: true,
        victoryCondition: "district_duo_twist",
      },
      seed: 777,
    };

    // Not every roll kills only the weakened rival, so look for one that does.
    const phasesPlayed = Array.from({ length: 200 }, (_, seed) => advanceGamePhase({ gameState: { ...state, seed } }));
    const match = phasesPlayed.find(({ phaseResult }) => phaseResult.fallenTributeIds.join() === "cato");
    expect(match).toBeDefined();
    const { phaseResult, nextGameState } = match!; // checked above

    expect(phaseResult.isVictoryTriggered).toBe(true);
    expect(phaseResult.winnerIds).toEqual(["katniss", "peeta"]);
    expect(phaseResult.events.find((event) => event.victimIds)?.thematicContext?.stakes).toContain("Katniss and Peeta won");
    expect(nextGameState.status).toBe("finished");
    expect(nextGameState.tributes.get("katniss")?.placement).toBe(1);
    expect(nextGameState.tributes.get("peeta")?.placement).toBe(1);
  });

  it("does NOT trigger District Duo Twist if the final 2 tributes are from DIFFERENT districts", () => {
    const d12Katniss: EngineTribute = {
      id: "katniss",
      gameId: "game-diff",
      name: "Katniss",
      district: 12,
      gender: "female",
      personality: "Archer",
      physicalAspect: "Lean",
      avatarUrl: null,
      status: "alive",
      killCount: 2,
      biometrics: createInitialBiometrics(),
      inventory: [],
      deathPhaseId: null,
      placement: null,
    };

    const d2Cato: EngineTribute = {
      id: "cato",
      gameId: "game-diff",
      name: "Cato",
      district: 2,
      gender: "male",
      personality: "Warrior",
      physicalAspect: "Bulky",
      avatarUrl: null,
      status: "alive",
      killCount: 3,
      biometrics: createInitialBiometrics(),
      inventory: [],
      deathPhaseId: null,
      placement: null,
    };

    const tributes = new Map([
      ["katniss", d12Katniss],
      ["cato", d2Cato],
    ]);

    const state: EngineGameState = {
      gameId: "game-diff",
      title: "The 74th Hunger Games",
      arenaName: "Arena",
      arenaDescription: "Woods.",
      currentDay: 5,
      currentPhaseType: "day",
      phaseOrder: 9,
      status: "in_progress",
      winnerIds: null,
      tributes,
      alliances: new Map(),
      settings: {
        ...DEFAULT_RULES_STATE,
        enableBloodbath: true,
        enableMuttations: true,
        enableDisasters: true,
        enableSponsorDrops: true,
        victoryCondition: "district_duo_twist",
        combatLethality: "balanced",
      },
      seed: 888,
    };

    const { phaseResult, nextGameState } = advanceGamePhase({ gameState: state });

    // Since they are from different districts, game must continue if both survive, or finish with sole victor if one dies
    if (Array.from(nextGameState.tributes.values()).filter((t) => t.status === "alive").length === 2) {
      expect(phaseResult.isVictoryTriggered).toBe(false);
      expect(nextGameState.status).toBe("in_progress");
    } else {
      expect(phaseResult.isVictoryTriggered).toBe(true);
      expect(nextGameState.status).toBe("finished");
    }
  });

  it.each(["sole_victor", "no_victors"] as const)("plays whole games with %s to the right end", (victoryCondition) => {
    for (let game = 0; game < 40; game++) {
      const gameId = `victory-${game}`;
      const { settings } = createMockGameState();
      let state = createMockGameState({ gameId, seed: game, settings: { ...settings, victoryCondition } });
      while (state.status !== "finished") state = advanceGamePhase({ gameState: state }).nextGameState;

      const survivorCount = [...state.tributes.values()].filter(({ status }) => status === "alive").length;
      expect(survivorCount).toBe(victoryCondition === "no_victors" ? 0 : 1);
      expect(state.winnerIds).toHaveLength(survivorCount);
    }
  });

  it("ends without a victor when the last tribute dies under the no_victors rule", () => {
    // Single tribute about to die in a hazard / PvE event
    const dyingTribute: EngineTribute = {
      id: "t-solo",
      gameId: "game-mutual",
      name: "Last Standing",
      district: 3,
      gender: "male",
      personality: "Desperate",
      physicalAspect: "Exhausted",
      avatarUrl: null,
      status: "alive",
      killCount: 0,
      biometrics: { survival: 1, sanity: 1, physicalTag: "critically_injured", mentalTag: "delirious" },
      inventory: [],
      deathPhaseId: null,
      placement: null,
    };

    const tributes = new Map([["t-solo", dyingTribute]]);

    const state: EngineGameState = {
      gameId: "game-mutual",
      title: "The 74th Hunger Games",
      arenaName: "Arena",
      arenaDescription: "Woods.",
      currentDay: 6,
      currentPhaseType: "day",
      phaseOrder: 11,
      status: "in_progress",
      winnerIds: null,
      tributes,
      alliances: new Map(),
      settings: {
        ...DEFAULT_RULES_STATE,
        enableBloodbath: true,
        enableMuttations: true,
        enableDisasters: true,
        enableSponsorDrops: true,
        disasterFrequency: "frequent",
        victoryCondition: "no_victors",
      },
      seed: 999,
    };

    // Force a cataclysm phase where the solo tribute is killed
    const { phaseResult, nextGameState } = advanceGamePhase({
      gameState: state,
      customPhaseType: "cataclysm",
    });

    expect(phaseResult.isVictoryTriggered).toBe(true);
    expect(phaseResult.winnerIds).toEqual([]);
    expect(nextGameState.status).toBe("finished");
  });

  it("supports manual Gamemaker custom phase execution (e.g. cataclysm or npc_overload)", () => {
    const state = createMockGameState({}, 4);
    const { phaseResult, nextGameState } = advanceGamePhase({
      gameState: state,
      customPhaseType: "npc_overload",
    });

    expect(phaseResult.phaseType).toBe("npc_overload");
    expect(nextGameState.currentPhaseType).toBe("npc_overload");
    expect(phaseResult.events.every((e) => e.eventCategory === "mutt")).toBe(true);
  });

  // Without the limit these games run for more than 100 phases: the last allies do not fight each other, no hazard
  // hurts them, and sponsors keep healing them.
  it.each([99, 103, 104, 106])("ends a game of allies whom nothing can hurt (game %i)", (gameNumber) => {
    const gameId = `00000000-0000-4000-8000-${String(gameNumber).padStart(12, "0")}`;
    const { settings, ...gameFields } = toGameDbPayload(
      {
        ...TEST_ARENA,
        hazards: { enableBloodbath: false, enableMuttations: false, enableDisasters: false, enableSponsorDrops: true },
      },
      {
        ...DEFAULT_RULES_STATE,
        combatLethality: "gritty_survival",
        sponsorGenerosity: "abundance",
        enableMidGameFeast: false,
        enableSpecialEvents: false,
      }
    );
    const roster = initializeEngineRoster(
      Array.from({ length: 48 }, (_, i) => ({ ...TEST_TRIBUTES[0], id: `t-${i}`, name: `T${i}`, district: (i % 12) + 1 })),
      gameId
    );
    let gameState: EngineGameState = {
      ...dbGameStateToEngine({
        gameRow: {
          id: gameId,
          ...gameFields,
          settings,
          runtime_npcs: [],
          current_day: 0,
          current_phase_type: "day",
          status: "in_progress",
          winner_id: null,
        },
        tributeRows: [],
        phaseRows: [],
      }),
      tributes: roster,
      alliances: bootstrapInitialAlliances(
        [...roster.values()],
        settings.alliance_dynamic,
        gameId,
        createPRNG(deriveGameSeed(gameId))
      ),
    };

    while (gameState.status !== "finished" && gameState.phaseOrder < STALEMATE_PHASE_ORDER + 20) {
      gameState = advanceGamePhase({ gameState }).nextGameState;
    }
    expect(gameState.status).toBe("finished");
  });

  it("plays only cataclysms after the stalemate limit, whatever the hazard settings say", () => {
    const state = createMockGameState({ phaseOrder: STALEMATE_PHASE_ORDER, currentPhaseType: "day", currentDay: 20 }, 48);
    state.settings.enableDisasters = false;
    expect(advanceGamePhase({ gameState: state }).phaseResult).toMatchObject({ phaseType: "cataclysm", dayNumber: 20 });
  });

  describe("assertOneEventPerTribute", () => {
    const living = [...createMockGameState({}, 3).tributes.values()];
    const event = (...tributeIds: string[]): EngineEventOutcome => ({
      eventId: "event",
      eventOrder: 1,
      eventCategory: "social",
      outcomeType: "idle",
      tributeIds,
      killerIds: null,
      victimIds: null,
      stateDeltas: {},
    });

    it("accepts one event each", () => {
      expect(() => assertOneEventPerTribute(living, [event("t-1", "t-2"), event("t-3")])).not.toThrow();
    });

    it.each([
      ["a tribute without an event", [event("t-1", "t-2")], "without an event: t-3"],
      ["a tribute in two events", [event("t-1", "t-2"), event("t-3", "t-1")], "in several events: t-1"],
      ["a tribute who was already dead", [event("t-1", "t-2", "t-3"), event("t-9")], "not alive when the phase began: t-9"],
    ])("refuses %s", (_case, events, message) => {
      expect(() => assertOneEventPerTribute(living, events)).toThrow(message);
    });

    it("stops the engine from saving such a phase", () => {
      const resolver = getPhaseResolver("day");
      const resolvePhase = vi.spyOn(resolver, "resolvePhase").mockImplementation((context) => ({
        events: [event("t-1", "t-2")],
        fallenTributeIds: [],
        updatedTributes: context.allTributes,
        updatedAlliances: context.alliances,
      }));
      expect(() => advanceGamePhase({ gameState: createMockGameState({}, 3), customPhaseType: "day" })).toThrow(
        "without an event: t-3"
      );
      resolvePhase.mockRestore();
    });
  });
});
