/** A fight between two tributes while others are present, who help, run away, freeze or watch. */

import {
  BYSTANDER_HELP_MULTIPLIER,
  BYSTANDER_LOST_FIGHT_DAMAGE,
  BYSTANDER_REACTION_WEIGHTS,
  BYSTANDER_SANITY_CHANGES,
  BYSTANDER_SHAKEN_SANITY,
  BYSTANDER_WEAK_SURVIVAL,
} from "../constants";
import { getTributeAlliance, leaveAlliance } from "../alliances";
import { pickBehavior, type BehaviorTag } from "../behaviors";
import { applyBiometricDelta } from "../biometrics";
import type { Clash1v1Result } from "../combat/calculus";
import type { PRNG } from "../prng";
import type { EngineAlliance, EngineTribute, TributeStateDelta } from "../types";

export interface Bystander {
  tribute: EngineTribute;
  /** The fighter whose side they are on, if any. */
  partner?: EngineTribute;
}

export interface GroupFightResult {
  clash: Clash1v1Result;
  updatedTributes: EngineTribute[];
  updatedAlliances: EngineAlliance[];
  stateDeltas: Record<string, TributeStateDelta>;
}

type PartnerReaction = keyof typeof BYSTANDER_REACTION_WEIGHTS.partner;
type OutsiderReaction = keyof typeof BYSTANDER_REACTION_WEIGHTS.outsider;

export function resolveGroupFight(params: {
  fighterA: EngineTribute;
  fighterB: EngineTribute;
  bystanders: Bystander[];
  alliances: Map<string, EngineAlliance>;
  phaseId: string;
  prng: PRNG;
  /** The multipliers hold the help that each fighter gets. */
  fight: (multiplierA: number, multiplierB: number) => Clash1v1Result;
}): GroupFightResult {
  const { fighterA, fighterB, bystanders, alliances, phaseId, prng, fight } = params;

  // 1. Everyone reacts before the outcome is known, because help changes it.
  const usedTags: BehaviorTag[] = [];
  const reactions = bystanders.map(({ tribute, partner }) => {
    const part = partner ? rollPartnerReaction(tribute, prng) : rollOutsiderReaction(prng);
    const behavior = pickBehavior(part, tribute, usedTags, prng);
    usedTags.push(behavior);
    return { tribute, partner, part, behavior };
  });
  const helpFor = (fighter: EngineTribute) =>
    BYSTANDER_HELP_MULTIPLIER ** reactions.filter(({ part, partner }) => part === "helps" && partner?.id === fighter.id).length;

  const clash = fight(helpFor(fighterA), helpFor(fighterB));

  // 2. The consequences for the others.
  const stateDeltas: Record<string, TributeStateDelta> = { ...clash.stateDeltas };
  const updatedTributes = [clash.updatedVictor, clash.updatedLoser];
  const updatedAlliances = new Map<string, EngineAlliance>();

  // Whoever is killed in their sleep gets no help: the others notice too late.
  const isOverAtOnce = clash.stateDeltas[clash.loserId]?.wasAsleep ?? false;

  for (const { tribute, partner, ...reaction } of reactions) {
    const isTooLate = isOverAtOnce && reaction.part === "helps";
    const part = isTooLate ? "stunned" : reaction.part;
    const behavior = isTooLate ? pickBehavior("stunned", tribute, usedTags, prng) : reaction.behavior;
    if (isTooLate) usedTags.push(behavior);

    const hasLostWithPartner = part === "helps" && !clash.isStandoff && partner?.id === clash.loserId;
    const updated = applyBiometricDelta(tribute, {
      // Bystanders get hurt, but never die: they are not the ones who fight.
      survivalDelta: hasLostWithPartner ? -Math.min(BYSTANDER_LOST_FIGHT_DAMAGE, tribute.biometrics.survival - 1) : 0,
      sanityDelta: BYSTANDER_SANITY_CHANGES[part],
    });
    updatedTributes.push(updated);

    let note = `${tribute.name} did not take part in the fight.`;
    if (part === "helps") {
      const opponent = partner === fighterA ? fighterB : fighterA;
      note = `${tribute.name} helped ${partner!.name} against ${opponent.name}.`; // only partners help
    }
    if (part === "escapes") note = `${tribute.name} got away from the fight.`;
    if (part === "deserts") {
      note = `${tribute.name} was on the side of ${partner!.name}, but ran away.`; // only partners desert
      const alliance = getTributeAlliance(alliances, tribute.id);
      if (alliance) {
        updatedAlliances.set(alliance.id, leaveAlliance(updatedAlliances.get(alliance.id) ?? alliance, tribute.id, phaseId));
        note += " Their alliance is over.";
      }
    }

    stateDeltas[tribute.id] = {
      tributeId: tribute.id,
      survivalDelta: updated.biometrics.survival - tribute.biometrics.survival,
      sanityDelta: updated.biometrics.sanity - tribute.biometrics.sanity,
      behavior,
      narrativeNotes: note,
    };
  }

  return { clash, updatedTributes, updatedAlliances: [...updatedAlliances.values()], stateDeltas };
}

function rollPartnerReaction({ biometrics }: EngineTribute, prng: PRNG): PartnerReaction {
  const isShaken = biometrics.sanity < BYSTANDER_SHAKEN_SANITY;
  const isWeak = biometrics.survival < BYSTANDER_WEAK_SURVIVAL;
  const { helps, deserts, stunned } = BYSTANDER_REACTION_WEIGHTS.partner;
  return prng.pickWeighted<PartnerReaction>(
    ["helps", "deserts", "stunned"],
    [isShaken || isWeak ? helps / 2 : helps, isShaken ? deserts * 2 : deserts, stunned]
  );
}

function rollOutsiderReaction(prng: PRNG): OutsiderReaction {
  const { watches, escapes, stunned } = BYSTANDER_REACTION_WEIGHTS.outsider;
  return prng.pickWeighted<OutsiderReaction>(["watches", "escapes", "stunned"], [watches, escapes, stunned]);
}
