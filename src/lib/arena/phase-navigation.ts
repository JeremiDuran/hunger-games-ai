import type { TributeStateDelta } from "@/lib/engine/types";
import type { Tables } from "@/types/database";

type PhaseEvent = Tables<"game_phase_events">;

type Phase = Pick<Tables<"game_phases">, "id" | "day_number" | "fallen_tribute_ids"> & {
  game_phase_events?: Pick<PhaseEvent, "victim_ids" | "state_delta" | "thematic_context">[];
};

/** What the arena can show: a phase, or everyone who fell before the next morning. */
export type ArenaStep<P> =
  | { kind: "phase"; id: string; phase: P }
  /** `phase` is the night that has ended, and `since` holds all phases after the previous step of this kind. */
  | { kind: "fallen"; id: string; phase: P; since: P[] };

export interface FallenTribute<P> {
  tributeId: string;
  phase: P;
  killerId: string | null;
  /** The mutt or hazard that killed them. */
  threatName: string | null;
}

function getKillerId(stateDelta: PhaseEvent["state_delta"], victimId: string): string | null {
  // Only the engine writes this column.
  const deltas = stateDelta as unknown as Record<string, TributeStateDelta>;
  return deltas[victimId]?.killerId ?? null;
}

/** The step before and after the given one, by position in the list. */
export function getAdjacentSteps<Step extends { id: string }>(steps: Step[], stepId: string | null) {
  const index = steps.findIndex((step) => step.id === stepId);
  if (index === -1) return { previous: null, next: null };
  return { previous: steps[index - 1] ?? null, next: steps[index + 1] ?? null };
}

/**
 * Puts the fallen after every night. The second phase of a day is its night, even when a cataclysm takes its place.
 * `isMorningNext`: the player has read all of the latest phase and the game goes on. Otherwise it would give away deaths.
 */
export function buildArenaSteps<P extends Phase>(phases: P[], isMorningNext: boolean): ArenaStep<P>[] {
  const steps: ArenaStep<P>[] = [];
  let since: P[] = [];

  phases.forEach((phase, index) => {
    steps.push({ kind: "phase", id: phase.id, phase });
    since.push(phase);

    const isNight = phases[index - 1]?.day_number === phase.day_number;
    const isLatest = index === phases.length - 1;
    if (isNight && (!isLatest || isMorningNext)) {
      steps.push({ kind: "fallen", id: `${phase.id}-fallen`, phase, since });
      since = [];
    }
  });
  return steps;
}

/**
 * Where the player continues in the events of the latest phase, in their order. Never at an event they have not asked for,
 * except for the first one. An event whose text was not saved comes first, so that it can be tried again.
 */
export function getResumeIndex(events: Pick<PhaseEvent, "narrative_text" | "requested_at">[]) {
  const lastRequested = events.findLastIndex((event) => event.requested_at !== null);
  const firstUntold = events.findIndex((event) => !event.narrative_text.trim());
  return Math.max(0, firstUntold === -1 ? lastRequested : Math.min(firstUntold, lastRequested));
}

/** Who had died, and how many each tribute had killed, once the given events were over. */
export function getStandings(events: Pick<PhaseEvent, "victim_ids" | "state_delta">[]) {
  /** In the order in which they died. */
  const fallenIds: string[] = [];
  const killsByTribute = new Map<string, number>();

  for (const { victim_ids: victimIds, state_delta: stateDelta } of events) {
    for (const victimId of victimIds ?? []) {
      fallenIds.push(victimId);
      const killerId = getKillerId(stateDelta, victimId);
      if (killerId) killsByTribute.set(killerId, (killsByTribute.get(killerId) ?? 0) + 1);
    }
  }
  return { fallenIds, killsByTribute };
}

/** Everyone who died in the given phases, in order. */
export function getFallen<P extends Phase>(phases: P[]): FallenTribute<P>[] {
  return phases.flatMap((phase) =>
    phase.fallen_tribute_ids.map((tributeId) => {
      const event = phase.game_phase_events?.find(({ victim_ids }) => victim_ids?.includes(tributeId));
      // Only the engine writes this column.
      const context = event?.thematic_context as { npcName?: string; hazardName?: string } | null | undefined;
      return {
        tributeId,
        phase,
        killerId: event ? getKillerId(event.state_delta, tributeId) : null,
        threatName: context?.npcName ?? context?.hazardName ?? null,
      };
    })
  );
}
