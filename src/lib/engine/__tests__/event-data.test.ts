import { describe, expect, it } from "vitest";
import { DEFAULT_RULES_STATE } from "@/lib/schemas/setup";
import { deriveGameSeed, initializeEngineRoster } from "../adapters";
import { areTributesAllied, bootstrapInitialAlliances } from "../alliances";
import { getBehaviorPart, getBehaviorText } from "../behaviors";
import { countLivingBefore } from "../event-context";
import { getItemName } from "../items/buffs";
import { advanceGamePhase } from "../orchestrator";
import { createPRNG } from "../prng";
import type { EngineAlliance, EngineGameState, EnginePhaseResult, EngineTribute } from "../types";

/** Half with small pacts and half with career packs, whose betrayals have witnesses. */
const GAME_COUNT = 60;
const TRIBUTE_COUNT = 24;

function createGame(index: number): EngineGameState {
  const gameId = `game-${index}`;
  const seed = deriveGameSeed(gameId);
  const allianceDynamic = index % 2 === 0 ? "dynamic_pacts" : "career_pack";
  const tributes = initializeEngineRoster(
    Array.from({ length: TRIBUTE_COUNT }, (_, i) => ({
      id: `t-${i}`,
      name: `Tribute ${i}`,
      district: Math.floor(i / 2) + 1,
      gender: "female",
      personality: "Calm",
      physicalAspect: "Tall",
      avatarUrl: null,
    })),
    gameId
  );
  return {
    gameId,
    title: "Event data",
    arenaName: "Sawmill Complex",
    arenaDescription: "A huge sawmill with circular saws and drifts of sawdust.",
    currentDay: 0,
    currentPhaseType: "bloodbath",
    phaseOrder: 0,
    status: "in_progress",
    winnerIds: null,
    tributes,
    alliances: bootstrapInitialAlliances([...tributes.values()], allianceDynamic, gameId, createPRNG(seed)),
    settings: {
      ...DEFAULT_RULES_STATE,
      allianceDynamic,
      enableBloodbath: true,
      enableMuttations: true,
      enableDisasters: true,
      enableSponsorDrops: true,
    },
    seed,
  };
}

interface PlayedPhase {
  before: Map<string, EngineTribute>;
  alliancesBefore: Map<string, EngineAlliance>;
  alliancesAfter: Map<string, EngineAlliance>;
  result: EnginePhaseResult;
}

function playGame(index: number): PlayedPhase[] {
  const phases: PlayedPhase[] = [];
  let gameState = createGame(index);
  while (gameState.status !== "finished") {
    const { phaseResult, nextGameState } = advanceGamePhase({ gameState });
    phases.push({
      before: gameState.tributes,
      alliancesBefore: gameState.alliances,
      alliancesAfter: nextGameState.alliances,
      result: phaseResult,
    });
    gameState = nextGameState;
  }
  return phases;
}

const sortedNames = (tribute: EngineTribute) => tribute.inventory.map(getItemName).sort();

describe("event data over whole games", () => {
  const games = Array.from({ length: GAME_COUNT }, (_, index) => playGame(index));
  const phases = games.flat();

  it("records every participant as they were when the event began", () => {
    for (const { before, result } of phases) {
      const inventories = new Map([...before].map(([id, tribute]) => [id, sortedNames(tribute)]));

      for (const event of result.events) {
        expect(Object.keys(event.stateDeltas).sort()).toEqual([...event.tributeIds].sort());

        for (const [id, delta] of Object.entries(event.stateDeltas)) {
          expect([...(delta.before?.inventory ?? [])].sort()).toEqual(inventories.get(id));
          expect(delta.before).toMatchObject(before.get(id)!.biometrics);

          // What the event says it changed must lead to what the tribute carries afterwards.
          const next = [...inventories.get(id)!, ...(delta.itemsGained ?? []).map(getItemName)];
          for (const item of [delta.itemsLost, delta.itemsConsumed, delta.itemsDestroyed].flatMap((list) => list ?? [])) {
            const index = next.indexOf(getItemName(item));
            expect(index).toBeGreaterThanOrEqual(0);
            next.splice(index, 1);
          }
          inventories.set(id, next.sort());
        }
      }

      for (const [id, tribute] of result.updatedTributes) {
        expect(inventories.get(id)).toEqual(sortedNames(tribute));
      }
    }
  });

  it("names the right killer and victim", () => {
    for (const { result } of phases) {
      for (const event of result.events.filter((event) => event.outcomeType === "death")) {
        const fatalIds = Object.values(event.stateDeltas).filter((delta) => delta.isFatal).map((delta) => delta.tributeId);
        expect([...(event.victimIds ?? [])].sort()).toEqual(fatalIds.sort());

        const killerIds = Object.values(event.stateDeltas).flatMap((delta) => delta.killerId ?? []);
        expect([...(event.killerIds ?? [])].sort()).toEqual([...new Set(killerIds)].sort());
        for (const { tributeId, killerId } of Object.values(event.stateDeltas)) expect(killerId).not.toBe(tributeId);
      }
    }
  });

  it("says who won in every fight", () => {
    const fights = phases
      .flatMap(({ result }) => result.events)
      .filter((event) => event.eventCategory === "combat" || event.killerIds?.length);

    expect(fights.length).toBeGreaterThan(0);
    for (const event of fights) expect(event.thematicContext?.outcomeSummary).toBeTruthy();
  });

  it("puts every living tribute in exactly one event of every phase", () => {
    for (const { before, result } of phases) {
      const livingIds = [...before.values()].filter((tribute) => tribute.status === "alive").map(({ id }) => id);
      const participantIds = result.events.flatMap((event) => event.tributeIds);
      expect(participantIds.sort()).toEqual(livingIds.sort());
    }
  });

  it("gives everyone in an event a different behavior that fits what happened to them", () => {
    for (const { result } of phases) {
      for (const event of result.events) {
        const behaviors = event.tributeIds.map((id) => event.stateDeltas[id].behavior);
        expect(new Set(behaviors).size).toBe(event.tributeIds.length);

        event.tributeIds.forEach((id, index) => {
          const behavior = behaviors[index]!; // a missing one fails below
          expect(getBehaviorText(behavior)).toBeTruthy();
          const part = getBehaviorPart(behavior);
          const isVictim = event.victimIds?.includes(id) ?? false;
          expect(part === "killer").toBe(!isVictim && (event.killerIds?.includes(id) ?? false));
          expect(["killed", "killedAsleep", "threatVictim", "hardshipVictim"].includes(part)).toBe(isVictim);
        });
      }
    }
  });

  it("leaves out behaviors that would spoil a moment that matters", () => {
    const tooCasual = ["alone.hummed", "camp.joke", "standoff.later", "loser.pride", "killedAsleep.pack", "threatSurvivor.laughed"];
    let climaxCount = 0;
    for (const { before, result } of phases) {
      const livingBefore = countLivingBefore(result.events, [...before.values()].filter(({ status }) => status === "alive").length);
      const isArenaEvent = result.phaseType === "cataclysm" || result.phaseType === "npc_overload";
      result.events.forEach((event, index) => {
        if (!isArenaEvent && livingBefore[index] > 4) return;
        climaxCount++;
        const tags = Object.values(event.stateDeltas).map(({ behavior }) => behavior);
        expect(tags.filter((tag) => tag && tooCasual.includes(tag))).toEqual([]);
        if (event.thematicContext?.stakes) expect(tags).not.toContain("camp.planner");
      });
    }
    expect(climaxCount).toBeGreaterThan(0);
  });

  it("tells the storyteller which death ends the game", () => {
    for (const game of games) {
      const { result } = game.at(-1)!; // every game has phases
      const winner = result.updatedTributes.get(result.winnerIds![0])!; // the rule of these games asks for a victor
      const lastDeath = result.events.findLast((event) => event.victimIds?.length);
      expect(lastDeath?.thematicContext?.stakes).toContain(winner.name);
    }
  });

  it("lets allies fight each other only when one betrays the others", () => {
    for (const { alliancesBefore, result } of phases) {
      for (const { tributeIds } of result.events.filter((event) => event.eventCategory === "combat")) {
        expect(areTributesAllied(alliancesBefore, tributeIds[0], tributeIds[1])).toBe(false);
      }
    }
  });

  it("ends the alliance of a tribute who deserts their partner", () => {
    const desertions = phases.flatMap(({ alliancesBefore, alliancesAfter, result }) =>
      result.events.flatMap((event) =>
        event.tributeIds
          .filter((id) => event.stateDeltas[id]?.behavior?.startsWith("deserts."))
          .flatMap((id) =>
            event.tributeIds
              .filter((other) => areTributesAllied(alliancesBefore, id, other))
              .map((other) => areTributesAllied(alliancesAfter, id, other))
          )
      )
    );
    expect(desertions.length).toBeGreaterThan(0);
    expect(desertions).not.toContain(true);
  });

  it("numbers the events of every phase from 1", () => {
    for (const { result } of phases) {
      expect(result.events.map((event) => event.eventOrder)).toEqual(result.events.map((_, i) => i + 1));
    }
  });

  it("adds sponsor gifts to an event that already exists", () => {
    const gifts = phases.flatMap(({ result }) => result.events).filter((event) => event.thematicContext?.sponsorGift);
    expect(gifts.length).toBeGreaterThan(0);
    for (const { thematicContext, stateDeltas } of gifts) {
      expect(Object.values(stateDeltas).flatMap((delta) => delta.itemsGained ?? [])).toContain(thematicContext?.sponsorGift);
    }
  });
});
