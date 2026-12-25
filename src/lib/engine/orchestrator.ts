/**
 * Hunger Games AI — Engine Phase Orchestrator & State Machine
 * Deterministic master advancement function managing phase transitions, PRNG seeding,
 * victory condition evaluation, phase event completeness validation, and state persistence assembly.
 */

import {
  EngineGameState,
  EnginePhaseResult,
  PhaseType,
  EngineTribute,
  EngineEventOutcome,
} from "./types";
import { assignBehaviors } from "./behaviors";
import { addStakes } from "./event-context";
import { createPRNG, PRNG } from "./prng";
import { getPhaseResolver } from "./phases";
import {
  STALEMATE_PHASE_ORDER,
  SPECIAL_EVENT_MIN_LIVING,
  MAX_PHASE_REROLLS,
  FEAST_MIN_LIVING_TRIBUTES,
  FEAST_EARLIEST_DAY,
  FEAST_HARD_CAP_DAY,
  FEAST_HALFWAY_RATIO,
} from "./constants";

/**
 * Throws unless every living tribute is in exactly one event of the phase.
 * Lists IDs, not names, because the message is logged and players write the names.
 */
export function assertOneEventPerTribute(livingTributes: EngineTribute[], events: EngineEventOutcome[]): void {
  const eventCounts = new Map(livingTributes.map((tribute) => [tribute.id, 0]));
  const strangerIds: string[] = [];

  for (const event of events) {
    for (const id of event.tributeIds) {
      const count = eventCounts.get(id);
      if (count === undefined) strangerIds.push(id);
      else eventCounts.set(id, count + 1);
    }
  }

  const idsWhere = (isWrong: (count: number) => boolean) =>
    Array.from(eventCounts).filter(([, count]) => isWrong(count)).map(([id]) => id);
  const problems = [
    ["without an event", idsWhere((count) => count === 0)],
    ["in several events", idsWhere((count) => count > 1)],
    ["not alive when the phase began", strangerIds],
  ] as const;

  const messages = problems.filter(([, ids]) => ids.length > 0).map(([label, ids]) => `${label}: ${ids.join(", ")}`);
  if (messages.length > 0) {
    throw new Error(`Every living tribute must be in exactly one event of a phase. Tributes ${messages.join("; ")}`);
  }
}

export interface AdvancePhaseInput {
  gameState: EngineGameState;
  customPhaseType?: PhaseType;
  phaseIdOverride?: string;
}

export interface AdvancePhaseOutput {
  phaseResult: EnginePhaseResult;
  nextGameState: EngineGameState;
}

/**
 * Generates a deterministic RFC 4122 v4 compliant UUID using the phase PRNG instance.
 */
export function generateDeterministicUuid(prng: PRNG): string {
  const hex = "0123456789abcdef";
  const yHex = "89ab";
  let uuid = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += "-";
    } else if (i === 14) {
      uuid += "4"; // version 4
    } else if (i === 19) {
      uuid += yHex[prng.nextInt(0, 3)]; // variant RFC 4122
    } else {
      uuid += hex[prng.nextInt(0, 15)];
    }
  }
  return uuid;
}

function hasSurvivor(tributes: Map<string, EngineTribute>): boolean {
  return Array.from(tributes.values()).some((t) => t.status === "alive" && t.biometrics.survival > 0);
}

/**
 * Pure, deterministic function that advances a game to its next procedural phase.
 */
export function advanceGamePhase(input: AdvancePhaseInput): AdvancePhaseOutput {
  const { gameState, customPhaseType, phaseIdOverride } = input;

  // 1. If game is already finished, return immediate no-op result
  if (gameState.status === "finished") {
    const endPrng = createPRNG(`${gameState.gameId}-phase-end-${gameState.seed}`);
    const emptyResult: EnginePhaseResult = {
      phaseId: phaseIdOverride ?? generateDeterministicUuid(endPrng),
      gameId: gameState.gameId,
      dayNumber: gameState.currentDay,
      phaseType: gameState.currentPhaseType,
      phaseOrder: gameState.phaseOrder,
      events: [],
      fallenTributeIds: [],
      updatedTributes: gameState.tributes,
      isVictoryTriggered: true,
      winnerIds: gameState.winnerIds,
    };
    return { phaseResult: emptyResult, nextGameState: gameState };
  }

  // 2. Determine next phase type and day number
  const nextPhaseOrder = gameState.phaseOrder + 1;
  const { nextPhaseType, nextDayNumber } = computeNextPhaseStep({
    gameState,
    customPhaseType,
  });

  // 3. Instantiate deterministic PRNG for this specific phase round
  const prng = createPRNG(
    `${gameState.gameId}-phase-${nextPhaseOrder}-${nextPhaseType}-${gameState.seed}`
  );

  const phaseId = phaseIdOverride ?? generateDeterministicUuid(prng);

  // 4. Resolve the phase via registered PhaseResolver strategy
  const resolver = getPhaseResolver(nextPhaseType);
  const livingTributesBeforePhase = Array.from(gameState.tributes.values()).filter(
    (t) => t.status === "alive"
  );

  const initialAliveCount = livingTributesBeforePhase.length;

  // Resolvers add the mutts they create to the settings, so each attempt gets its own copy.
  const resolveWith = (attemptPrng: PRNG) => {
    const settings = { ...gameState.settings, customNpcs: [...(gameState.settings.customNpcs ?? [])] };
    const output = resolver.resolvePhase({
      gameId: gameState.gameId,
      dayNumber: nextDayNumber,
      phaseType: nextPhaseType,
      phaseOrder: nextPhaseOrder,
      aliveTributes: livingTributesBeforePhase,
      allTributes: gameState.tributes,
      alliances: gameState.alliances,
      settings,
      prng: attemptPrng,
      arenaName: gameState.arenaName,
      arenaDescription: gameState.arenaDescription,
      cornucopiaDescription: gameState.cornucopiaDescription,
    });
    return { ...output, settings };
  };

  // A game needs a victor, unless its rule says otherwise: a phase that nobody survives is rolled again.
  let resolution = resolveWith(prng);
  if (gameState.settings.victoryCondition !== "no_victors") {
    for (let attempt = 1; !hasSurvivor(resolution.updatedTributes); attempt++) {
      if (attempt > MAX_PHASE_REROLLS) throw new Error(`Nobody survives phase ${nextPhaseOrder} of game ${gameState.gameId}`);
      resolution = resolveWith(createPRNG(`${gameState.gameId}-phase-${nextPhaseOrder}-reroll-${attempt}-${gameState.seed}`));
    }
  }

  assertOneEventPerTribute(livingTributesBeforePhase, resolution.events);

  // 5. Update placement and deathPhaseId for any tributes who fell in this phase
  const updatedTributes = new Map<string, EngineTribute>(resolution.updatedTributes);

  // Invariant Defense: Gather all fallen IDs, ensuring any tribute that transitioned
  // to 'dead' or hit survival <= 0 during phase resolution is accounted for
  const allFallenIds = [...resolution.fallenTributeIds];
  for (const [id, tribute] of updatedTributes.entries()) {
    if ((tribute.status === "dead" || tribute.biometrics.survival <= 0) && !allFallenIds.includes(id)) {
      const prior = gameState.tributes.get(id);
      if (prior && prior.status === "alive") {
        allFallenIds.push(id);
      }
    }
  }

  // Assign ordered placements to fallen tributes in reverse order of survival
  for (let i = 0; i < allFallenIds.length; i++) {
    const fallenId = allFallenIds[i];
    const fallen = updatedTributes.get(fallenId);
    if (fallen) {
      const calculatedPlacement = initialAliveCount - i;
      updatedTributes.set(fallenId, {
        ...fallen,
        status: "dead",
        deathPhaseId: phaseId,
        placement: fallen.placement ?? Math.max(2, calculatedPlacement),
      });
    }
  }

  // 6. Evaluate Victory Conditions
  const finalAliveTributes = Array.from(updatedTributes.values()).filter(
    (t) => t.status === "alive"
  );

  let isVictory = false;
  let winnerIds: string[] | null = null;

  // Case A: Sole Victor (1 tribute alive). Under "no_victors" the game goes on until they are dead too.
  if (finalAliveTributes.length === 1 && gameState.settings.victoryCondition !== "no_victors") {
    isVictory = true;
    const victor = finalAliveTributes[0];
    winnerIds = [victor.id];
    updatedTributes.set(victor.id, {
      ...victor,
      placement: 1,
    });
  }
  // Case B: No Victors (0 tributes alive)
  else if (finalAliveTributes.length === 0) {
    isVictory = true;
    winnerIds = [];
    // Ensure all final fallen tributes have placement assigned
    for (const fallenId of allFallenIds) {
      const fallen = updatedTributes.get(fallenId);
      if (fallen && (fallen.placement === null || fallen.placement === 1)) {
        updatedTributes.set(fallenId, {
          ...fallen,
          placement: 2,
        });
      }
    }
  }
  // Case C: District Duo Twist (2 tributes alive from the same district)
  else if (
    gameState.settings.victoryCondition === "district_duo_twist" &&
    finalAliveTributes.length === 2 &&
    finalAliveTributes[0].district === finalAliveTributes[1].district
  ) {
    isVictory = true;
    winnerIds = [finalAliveTributes[0].id, finalAliveTributes[1].id];
    for (const duoVictor of finalAliveTributes) {
      updatedTributes.set(duoVictor.id, {
        ...duoVictor,
        placement: 1,
      });
    }
  }

  const winnerNames = (winnerIds ?? []).flatMap((id) => updatedTributes.get(id)?.name ?? []);
  const events = assignBehaviors(addStakes(resolution.events, initialAliveCount, winnerNames), {
    tributesBefore: gameState.tributes,
    alliances: gameState.alliances,
    phaseType: nextPhaseType,
    prng,
  });

  const phaseResult: EnginePhaseResult = {
    phaseId,
    gameId: gameState.gameId,
    dayNumber: nextDayNumber,
    phaseType: nextPhaseType,
    phaseOrder: nextPhaseOrder,
    events,
    fallenTributeIds: allFallenIds,
    updatedTributes,
    isVictoryTriggered: isVictory,
    winnerIds,
  };

  const hasFeastOccurred =
    gameState.hasFeastOccurred === true ||
    nextPhaseType === "feast" ||
    gameState.currentPhaseType === "feast";

  // Determine if this outgoing phase was daytime or nighttime
  const wasDaytime =
    gameState.currentPhaseType === "bloodbath"
      ? false
      : gameState.currentPhaseType === "day" || gameState.currentPhaseType === "feast"
      ? true
      : gameState.currentPhaseType === "night"
      ? false
      : gameState.currentDiurnalSlot !== undefined
      ? gameState.currentDiurnalSlot === "day"
      : gameState.settings.enableBloodbath
      ? gameState.phaseOrder % 2 === 0
      : gameState.phaseOrder % 2 === 1;

  const nextDiurnalSlot: "day" | "night" = wasDaytime ? "night" : "day";

  const nextGameState: EngineGameState = {
    ...gameState,
    settings: resolution.settings,
    currentDay: nextDayNumber,
    currentPhaseType: nextPhaseType,
    phaseOrder: nextPhaseOrder,
    status: isVictory ? "finished" : "in_progress",
    winnerIds,
    tributes: updatedTributes,
    alliances: resolution.updatedAlliances,
    hasFeastOccurred,
    currentDiurnalSlot: nextDiurnalSlot,
  };

  return {
    phaseResult,
    nextGameState,
  };
}

// ==========================================
// Helper: Phase Step State Transition
// ==========================================

interface ComputePhaseStepParams {
  gameState: EngineGameState;
  customPhaseType?: PhaseType;
}

export function computeNextPhaseStep(params: ComputePhaseStepParams): {
  nextPhaseType: PhaseType;
  nextDayNumber: number;
} {
  const { gameState, customPhaseType } = params;

  if (customPhaseType) {
    return {
      nextPhaseType: customPhaseType,
      nextDayNumber: gameState.currentDay || 1,
    };
  }

  // Initial Match Start (phaseOrder === 0)
  if (gameState.phaseOrder === 0) {
    if (gameState.settings.enableBloodbath) {
      return { nextPhaseType: "bloodbath", nextDayNumber: 0 };
    }
    // Bloodbath bypassed: Start directly at Day 1 Day phase
    return { nextPhaseType: "day", nextDayNumber: 1 };
  }

  const aliveCount = Array.from(gameState.tributes.values()).filter(
    (t) => t.status === "alive"
  ).length;

  // Determine whether current outgoing phase was in the Daytime or Nighttime slot
  const wasDaytime =
    gameState.currentPhaseType === "bloodbath"
      ? false
      : gameState.currentPhaseType === "day" || gameState.currentPhaseType === "feast"
      ? true
      : gameState.currentPhaseType === "night"
      ? false
      : gameState.currentDiurnalSlot !== undefined
      ? gameState.currentDiurnalSlot === "day"
      : gameState.settings.enableBloodbath
      ? gameState.phaseOrder % 2 === 0
      : gameState.phaseOrder % 2 === 1;

  // The Gamemakers end a stalemate with one cataclysm after another, whatever the hazard settings say.
  // The same goes for the last tribute of a game that must not have a victor.
  if (gameState.phaseOrder >= STALEMATE_PHASE_ORDER || aliveCount === 1) {
    return { nextPhaseType: "cataclysm", nextDayNumber: gameState.currentDay + (wasDaytime ? 0 : 1) };
  }

  // =========================================================================
  // Case A: Daytime Phase Just Concluded -> Transition to Nighttime Slot
  // =========================================================================
  if (wasDaytime) {
    const nextDayNumber = gameState.currentDay;

    // Special Events (Cataclysms & NPC Overloads):
    // Can be switched off by user (enableSpecialEvents === false).
    // Distinct from Feast: Do NOT appear until Day 3, are relatively rare (~10% flat chance),
    // and do NOT scale with days passing or tribute casualties.
    const specialEventsEnabled = gameState.settings.enableSpecialEvents !== false;

    if (specialEventsEnabled && nextDayNumber >= 3 && aliveCount >= SPECIAL_EVENT_MIN_LIVING) {
      // 1. Rare Themed NPC Overload (if muttations enabled)
      if (gameState.settings.enableMuttations) {
        const muttPrng = createPRNG(`${gameState.gameId}-night-mutt-eval-${nextDayNumber}-${gameState.seed}`);
        if (muttPrng.nextBoolean(0.10)) {
          return { nextPhaseType: "npc_overload", nextDayNumber };
        }
      }

      // 2. Rare Arena Cataclysm (if disasters enabled)
      if (gameState.settings.enableDisasters) {
        const disasterPrng = createPRNG(`${gameState.gameId}-night-cataclysm-eval-${nextDayNumber}-${gameState.seed}`);
        if (disasterPrng.nextBoolean(0.10)) {
          return { nextPhaseType: "cataclysm", nextDayNumber };
        }
      }
    }

    // Default Nighttime Phase
    return { nextPhaseType: "night", nextDayNumber };
  }

  // =========================================================================
  // Case B: Nighttime Phase Just Concluded -> Transition to Daytime Slot
  // =========================================================================
  const nextDayNumber = gameState.currentPhaseType === "bloodbath" ? 1 : gameState.currentDay + 1;

  // 1. Procedural Mid-Game Feast Scheduling (one-time, halfway soft cap, Day 14 hard cap)
  if (
    gameState.settings.enableMidGameFeast &&
    !gameState.hasFeastOccurred &&
    aliveCount >= FEAST_MIN_LIVING_TRIBUTES &&
    nextDayNumber >= FEAST_EARLIEST_DAY
  ) {
    if (nextDayNumber >= FEAST_HARD_CAP_DAY) {
      return { nextPhaseType: "feast", nextDayNumber };
    }

    const dayProgress = (nextDayNumber - 1) / (FEAST_HARD_CAP_DAY - 1);
    const totalTributes = gameState.tributes.size || 24;
    const casualtyRatio = (totalTributes - aliveCount) / totalTributes;
    const tributeProgress = Math.min(1.0, casualtyRatio / FEAST_HALFWAY_RATIO);
    const halfwayBonus = casualtyRatio >= FEAST_HALFWAY_RATIO ? 0.10 : 0.0;

    const rawProbability = (0.45 * dayProgress) + (0.45 * tributeProgress) + halfwayBonus;
    const feastProbability = Math.min(0.95, Math.max(0.05, rawProbability));

    const feastPrng = createPRNG(
      `${gameState.gameId}-feast-eval-day-${nextDayNumber}-${gameState.seed}`
    );
    if (feastPrng.nextBoolean(feastProbability)) {
      return { nextPhaseType: "feast", nextDayNumber };
    }
  }

  // 2. Special Events (Cataclysms & NPC Overloads):
  // Can be switched off by user (enableSpecialEvents === false).
  // Distinct from Feast: Do NOT appear until Day 3, are relatively rare (~10% flat chance),
  // and do NOT scale with days passing or tribute casualties.
  const specialEventsEnabled = gameState.settings.enableSpecialEvents !== false;

  if (specialEventsEnabled && nextDayNumber >= 3 && aliveCount >= SPECIAL_EVENT_MIN_LIVING) {
    // Rare Themed NPC Overload (if muttations enabled)
    if (gameState.settings.enableMuttations) {
      const muttPrng = createPRNG(`${gameState.gameId}-day-mutt-eval-${nextDayNumber}-${gameState.seed}`);
      if (muttPrng.nextBoolean(0.10)) {
        return { nextPhaseType: "npc_overload", nextDayNumber };
      }
    }

    // Rare Arena Cataclysm (if disasters enabled)
    if (gameState.settings.enableDisasters) {
      const disasterPrng = createPRNG(`${gameState.gameId}-day-cataclysm-eval-${nextDayNumber}-${gameState.seed}`);
      if (disasterPrng.nextBoolean(0.10)) {
        return { nextPhaseType: "cataclysm", nextDayNumber };
      }
    }
  }

  // Default Daytime Phase
  return { nextPhaseType: "day", nextDayNumber };
}
