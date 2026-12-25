/**
 * Hunger Games AI — AI Storyteller Payload Serializer
 * Pure transformation from procedural EngineEventOutcome to validated NarrativeRequest for src/lib/ai.ts.
 */

import { NarrativeVoice } from "@/types/setup";
import {
  EngineEventOutcome,
  EngineTribute,
  EventCategory,
  OutcomeType,
} from "./types";
import { getBehaviorPart, getBehaviorText } from "./behaviors";
import { getItemName } from "./items/buffs";
import {
  NarrativeRequest,
  NarrativeParticipant,
  NarrativeStateDelta,
  NarrativeThematicContext,
  ParticipantRole,
  narrativeRequestSchema,
} from "@/lib/schemas/narrative";

export interface NarrativeSerializationContext {
  simulationTitle: string;
  arenaName: string;
  arenaDescription: string;
  narrativeVoice: NarrativeVoice;
  tributes: Map<string, EngineTribute> | Record<string, EngineTribute>;
}

/**
 * Helper to get an EngineTribute from either a Map or Record by ID.
 */
function getTribute(
  tributes: Map<string, EngineTribute> | Record<string, EngineTribute>,
  id: string
): EngineTribute | undefined {
  if (tributes instanceof Map) {
    return tributes.get(id);
  }
  return tributes[id];
}

/**
 * Computes the narrative participant role from the outcome of the event.
 * Undefined when the event data does not say what the tribute did.
 */
export function computeParticipantRole(
  tributeId: string,
  event: EngineEventOutcome
): ParticipantRole | undefined {
  // 1. Explicit Victim or Killer roles. A killer who dies in the same event is a victim: `killedBy` says whom they killed.
  if (event.victimIds && event.victimIds.includes(tributeId)) {
    return "victim";
  }
  if (event.killerIds && event.killerIds.includes(tributeId)) {
    return "killer";
  }

  // 2. Solo encounter
  if (event.tributeIds.length === 1) {
    return event.eventCategory === "forage" ? "scavenger" : "solo";
  }

  // 3. Social / Alliance encounter
  if (event.eventCategory === "social") {
    return "ally";
  }

  // 4. Foraging encounter
  if (event.eventCategory === "forage") {
    return "scavenger";
  }

  // 5. Combat. Who won is in `outcomeSummary`. A theft or a near miss has no fight result, and only two participants.
  if (event.eventCategory === "combat") {
    const { behavior, fightResult } = event.stateDeltas[tributeId] ?? {};
    if (fightResult) return "fighter";
    if (behavior && getBehaviorPart(behavior) === "helps") return "ally";
    return Object.values(event.stateDeltas).some((delta) => delta.fightResult) ? "witness" : "fighter";
  }

  return undefined;
}

/**
 * Serializes a raw procedural event outcome into a validated NarrativeRequest for the AI Storyteller.
 */
export function serializeEventToNarrativePayload(
  event: EngineEventOutcome,
  context: NarrativeSerializationContext
): NarrativeRequest {
  const { simulationTitle, arenaName, arenaDescription, narrativeVoice, tributes } = context;

  // 1. Assemble participating tributes
  const participants: NarrativeParticipant[] = [];

  for (let i = 0; i < event.tributeIds.length; i++) {
    const id = event.tributeIds[i];
    const tribute = getTribute(tributes, id);

    if (tribute) {
      const role = computeParticipantRole(id, event);
      const behavior = event.stateDeltas[id]?.behavior;
      const state = event.stateDeltas[id]?.before ?? {
        ...tribute.biometrics,
        inventory: tribute.inventory.map(getItemName),
      };

      participants.push({
        id: tribute.id,
        name: tribute.name,
        district: tribute.district,
        personality: tribute.personality,
        physicalAspect: tribute.physicalAspect,
        ...state,
        role,
        behavior: behavior && getBehaviorText(behavior),
      });
    }
  }

  // 2. Extract State Deltas
  const fatalities: string[] = [];
  const killedBy: Record<string, string> = {};
  const healthChanges: Record<string, number> = {};
  const sanityChanges: Record<string, number> = {};
  const itemsGained: Record<string, string[]> = {};
  const itemsLost: Record<string, string[]> = {};
  const itemsConsumed: Record<string, string[]> = {};
  const itemsDestroyed: Record<string, string[]> = {};
  const notesList: string[] = event.thematicContext?.outcomeSummary ? [event.thematicContext.outcomeSummary] : [];

  for (const [tributeId, delta] of Object.entries(event.stateDeltas)) {
    if (delta.isFatal) {
      fatalities.push(tributeId);
    }
    if (delta.killerId) {
      killedBy[tributeId] = delta.killerId;
    }
    if (delta.survivalDelta !== 0) {
      healthChanges[tributeId] = delta.survivalDelta;
    }
    if (delta.sanityDelta !== 0) {
      sanityChanges[tributeId] = delta.sanityDelta;
    }
    if (delta.itemsGained && delta.itemsGained.length > 0) {
      itemsGained[tributeId] = delta.itemsGained.map(getItemName);
    }
    if (delta.itemsLost && delta.itemsLost.length > 0) {
      itemsLost[tributeId] = delta.itemsLost.map(getItemName);
    }
    if (delta.itemsConsumed && delta.itemsConsumed.length > 0) {
      itemsConsumed[tributeId] = delta.itemsConsumed.map(getItemName);
    }
    if (delta.itemsDestroyed && delta.itemsDestroyed.length > 0) {
      itemsDestroyed[tributeId] = delta.itemsDestroyed.map(getItemName);
    }
    if (delta.narrativeNotes) {
      notesList.push(delta.narrativeNotes);
    }
  }

  // Ensure victims in death outcome are included in fatalities
  if (event.outcomeType === "death" && event.victimIds) {
    for (const vId of event.victimIds) {
      if (!fatalities.includes(vId)) {
        fatalities.push(vId);
      }
    }
  }

  const stateDelta: NarrativeStateDelta = {
    fatalities,
    ...(Object.keys(killedBy).length > 0 ? { killedBy } : {}),
    healthChanges,
    sanityChanges,
    ...(Object.keys(itemsGained).length > 0 ? { itemsGained } : {}),
    ...(Object.keys(itemsLost).length > 0 ? { itemsLost } : {}),
    ...(Object.keys(itemsConsumed).length > 0 ? { itemsConsumed } : {}),
    ...(Object.keys(itemsDestroyed).length > 0 ? { itemsDestroyed } : {}),
    ...(notesList.length > 0 ? { narrativeNotes: notesList.join(" ") } : {}),
  };

  // 3. Assemble Thematic Context
  let thematicContext: NarrativeThematicContext | undefined = undefined;
  if (event.thematicContext) {
    thematicContext = {
      ...(event.thematicContext.cornucopiaDescription
        ? { cornucopiaDescription: event.thematicContext.cornucopiaDescription }
        : {}),
      ...(event.thematicContext.itemContested
        ? { itemContested: event.thematicContext.itemContested }
        : {}),
      ...(event.thematicContext.itemDiscovered
        ? { itemDiscovered: event.thematicContext.itemDiscovered }
        : {}),
      ...(event.thematicContext.npcName
        ? { npcName: event.thematicContext.npcName }
        : {}),
      ...(event.thematicContext.hazardName
        ? { hazardName: event.thematicContext.hazardName }
        : {}),
      ...(event.thematicContext.locationDescription
        ? { locationDescription: event.thematicContext.locationDescription }
        : {}),
      ...(event.thematicContext.sponsorGift ? { sponsorGift: event.thematicContext.sponsorGift } : {}),
      ...(event.thematicContext.stakes ? { stakes: event.thematicContext.stakes } : {}),
    };
  }

  // 4. Construct raw request payload
  const rawPayload: NarrativeRequest = {
    simulationTitle: simulationTitle.trim() || "The Hunger Games",
    arenaName: arenaName.trim() || "The Arena",
    arenaLore: arenaDescription.trim(),
    narrativeVoice,
    eventCategory: event.eventCategory as EventCategory,
    outcomeType: event.outcomeType as OutcomeType,
    participants,
    stateDelta,
    ...(thematicContext ? { thematicContext } : {}),
  };

  // 5. Layered validation defense
  return narrativeRequestSchema.parse(rawPayload);
}
