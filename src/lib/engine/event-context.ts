/** Details that phase resolvers add to an event, so that the storyteller knows exactly what happened. */

import { FINALE_TRIBUTE_COUNT } from "./constants";
import { getItemName } from "./items/buffs";
import type { EngineEventOutcome, EngineTribute, NPCCombatant, TributeStateDelta } from "./types";

/**
 * Adds to every participant's delta what they were like when the event began.
 * Pass the tributes as they were before the event, not the updated ones.
 */
export function withStateBefore(
  stateDeltas: Record<string, TributeStateDelta>,
  participants: EngineTribute[]
): Record<string, TributeStateDelta> {
  return Object.fromEntries(
    participants.map(({ id, biometrics, inventory }) => [
      id,
      {
        ...(stateDeltas[id] ?? { tributeId: id, survivalDelta: 0, sanityDelta: 0 }),
        before: { ...biometrics, inventory: inventory.map(getItemName) },
      },
    ])
  );
}

/** The context of an encounter with a mutt or a hazard. `lead` ends where the name of the threat follows. */
export function describeThreat(
  threat: Pick<NPCCombatant, "name" | "type" | "description">,
  lead: string,
  outcomeSummary: string
): NonNullable<EngineEventOutcome["thematicContext"]> {
  return {
    ...(threat.type === "hazard" ? { hazardName: threat.name } : { npcName: threat.name }),
    locationDescription: threat.description
      ? `${lead} ${threat.name}: ${threat.description}`
      : `${lead} ${threat.name}.`,
    outcomeSummary,
  };
}

/** How many tributes were alive before each event of a phase, in the order of the events. */
export function countLivingBefore(events: EngineEventOutcome[], livingAtStart: number): number[] {
  let living = livingAtStart;
  return events.map((event) => {
    const before = living;
    living -= event.victimIds?.length ?? 0;
    return before;
  });
}

/** Marks the events that decide the game, for the behaviors and for the storyteller. */
export function addStakes(events: EngineEventOutcome[], livingAtStart: number, winnerNames: string[]): EngineEventOutcome[] {
  const livingBefore = countLivingBefore(events, livingAtStart);
  const lastDeath = events.findLastIndex((event) => event.victimIds?.length);

  return events.map((event, index) => {
    const isLastDeath = winnerNames.length > 0 && index === lastDeath;
    const stakes = isLastDeath
      ? `With this the Games are over. ${winnerNames.join(" and ")} won.`
      : livingBefore[index] <= FINALE_TRIBUTE_COUNT
      ? "Only the last two tributes are still alive."
      : undefined;
    return stakes ? { ...event, thematicContext: { ...event.thematicContext, stakes } } : event;
  });
}
