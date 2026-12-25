/**
 * What happens to tributes during the night: alone, when two loners cross paths, or in a shared camp.
 * Every tribute passed in gets exactly one of these events.
 */

import type { CombatLethality } from "@/types/setup";
import {
  NIGHT_BAD_DREAMS_SANITY_PENALTY,
  NIGHT_BAD_DREAMS_SANITY_THRESHOLD,
  NIGHT_CAMP_ALARM_SANITY_RECOVERY,
  NIGHT_CAMP_SANITY_RECOVERY,
  NIGHT_CAMP_WOUND_THRESHOLD,
  NIGHT_ENCOUNTER_WEIGHTS,
  NIGHT_HAZARD_DAMAGE,
  NIGHT_HUNGER_THRESHOLD,
  NIGHT_LOST_ITEM_SANITY_PENALTY,
  NIGHT_NEAR_MISS_SANITY_PENALTY,
  NIGHT_SHARED_FIRE_SANITY_RECOVERY,
  NIGHT_SHARED_MEAL_SURVIVAL_RECOVERY,
  NIGHT_SHELTER_SANITY_RECOVERY,
  NIGHT_THEFT_SANITY_PENALTY,
  NIGHT_THEFT_SUCCESS_CHANCE,
  NIGHT_TRUCE_MIN_LIVING,
  NIGHT_WOUND_TREATMENT_THRESHOLD,
} from "../constants";
import { applyBiometricDelta } from "../biometrics";
import { resolve1v1Clash } from "../combat/calculus";
import { resolveArenaHazardAoE, resolveNightAmbush, resolveNightExposure } from "../combat/phase-calculus";
import { describeThreat, withStateBefore } from "../event-context";
import { evaluateConsumableRecovery, normalizeItems } from "../items/buffs";
import { claimItem, consumeItem, loseItem, stealItem } from "../items/lifecycle";
import { synthesizeItem } from "../items/synthesizer";
import type { EngineItem, ItemCategory } from "../items/types";
import { createDeck, type PRNG } from "../prng";
import { getArenaNight, pickArenaHazard } from "../thematics/arena-synthesizer";
import type { EngineEventOutcome, EngineTribute, TributeStateDelta } from "../types";

export interface NightEncounter {
  event: Omit<EngineEventOutcome, "eventId" | "eventOrder">;
  updatedTributes: EngineTribute[];
}

type LoneKind = keyof typeof NIGHT_ENCOUNTER_WEIGHTS.lone;
type PairKind = keyof typeof NIGHT_ENCOUNTER_WEIGHTS.pair;
type CampKind = keyof typeof NIGHT_ENCOUNTER_WEIGHTS.camp;

const BAD_DREAMS = [
  "nightmares about the tributes who had already died",
  "voices that nobody else could have heard",
  "the certainty that someone was standing close by in the dark",
  "dreams of home that ended with the sound of a cannon",
];

const NEAR_MISSES = [
  "spotted each other in the dark, and both backed away without a sound",
  "reached the same hiding place, stared at each other and left in opposite directions",
  "heard each other's footsteps and lay still until the other one was gone",
];

const CAMP_TALKS = [
  "talked in low voices about the homes they had left",
  "agreed on whom to avoid and whom to hunt the next day",
  "counted the cannon shots of the day and went over who was still alive",
  "promised each other that nobody would be left behind",
];

const CAMP_ALARMS = [
  "heard something circle the camp, and nobody slept much after that",
  "put out their fire when a light moved in the distance",
  "were all woken by a scream far away, and sat up armed until dawn",
];

/** The changes that really happened: gauges stop at their limits. */
function changesOf(before: EngineTribute, after: EngineTribute, details: Partial<TributeStateDelta> = {}): TributeStateDelta {
  return {
    tributeId: before.id,
    survivalDelta: after.biometrics.survival - before.biometrics.survival,
    sanityDelta: after.biometrics.sanity - before.biometrics.sanity,
    ...details,
  };
}

const findItem = (tribute: EngineTribute, category: ItemCategory): EngineItem | undefined =>
  normalizeItems(tribute.inventory).find((item) => item.category === category);

const listNames = (tributes: EngineTribute[]): string =>
  new Intl.ListFormat("en").format(tributes.map((tribute) => tribute.name));

interface NightContext {
  prng: PRNG;
  arenaName: string;
  arenaDescription: string;
  lethality: CombatLethality;
  hasHazards: boolean;
  livingCount: number;
}

/** The encounters of one night. It remembers what it has used, so that the same night does not repeat itself. */
export function createNight(context: NightContext) {
  const { prng, arenaName, arenaDescription, lethality, hasHazards, livingCount } = context;
  const scenery = getArenaNight(arenaName, arenaDescription);
  const drawDanger = createDeck(prng, scenery.dangers);
  const drawShelter = createDeck(prng, scenery.shelters);
  const drawBadDream = createDeck(prng, BAD_DREAMS);
  const drawNearMiss = createDeck(prng, NEAR_MISSES);
  const drawCampTalk = createDeck(prng, CAMP_TALKS);
  const drawCampAlarm = createDeck(prng, CAMP_ALARMS);
  const timesUsed = new Map<string, number>();

  /** Picks one of the possible kinds. Each use makes a kind less likely for the rest of the night. */
  function pickKind<Kind extends string>(weights: Record<Kind, number>, isPossible: Record<Kind, boolean>): Kind {
    const kinds = (Object.keys(weights) as Kind[]).filter((kind) => isPossible[kind]); // the keys of `weights` are Kinds
    const kind = prng.pickWeighted(kinds, kinds.map((name) => weights[name] / (1 + (timesUsed.get(name) ?? 0))));
    timesUsed.set(kind, (timesUsed.get(kind) ?? 0) + 1);
    return kind;
  }

  function resolveLone(tribute: EngineTribute): NightEncounter {
    const { name, biometrics } = tribute;
    const medicine = findItem(tribute, "medical");
    const food = findItem(tribute, "sustenance");

    const quiet = (
      after: EngineTribute,
      locationDescription: string,
      outcomeSummary: string,
      details?: Partial<TributeStateDelta>,
      outcome: Pick<EngineEventOutcome, "eventCategory" | "outcomeType"> = { eventCategory: "social", outcomeType: "idle" }
    ): NightEncounter => ({
      event: {
        ...outcome,
        tributeIds: [tribute.id],
        killerIds: null,
        victimIds: null,
        stateDeltas: withStateBefore({ [tribute.id]: changesOf(tribute, after, details) }, [tribute]),
        thematicContext: { locationDescription, outcomeSummary },
      },
      updatedTributes: [after],
    });

    const kind: LoneKind = pickKind(NIGHT_ENCOUNTER_WEIGHTS.lone, {
      exposure: true,
      shelter: true,
      scavenge: true,
      treatWounds: medicine !== undefined && biometrics.survival < NIGHT_WOUND_TREATMENT_THRESHOLD,
      meal: food !== undefined && biometrics.survival < NIGHT_HUNGER_THRESHOLD,
      badDreams: biometrics.sanity < NIGHT_BAD_DREAMS_SANITY_THRESHOLD,
      lostItem: tribute.inventory.length > 0,
      hazard: hasHazards,
    });

    switch (kind) {
      case "exposure": {
        const danger = drawDanger();
        const result = resolveNightExposure(tribute, { prng, danger });
        return {
          event: {
            eventCategory: "hazard",
            outcomeType: result.isFatal ? "death" : "wound",
            tributeIds: [tribute.id],
            killerIds: null,
            victimIds: result.isFatal ? [tribute.id] : null,
            stateDeltas: withStateBefore({ [tribute.id]: result.stateDelta }, [tribute]),
            thematicContext: {
              locationDescription: "Alone in the open, with no real shelter for the night.",
              outcomeSummary: result.narrativeNotes,
            },
          },
          updatedTributes: [result.updatedTribute],
        };
      }
      case "hazard": {
        const hazard = pickArenaHazard({ arenaName, arenaDescription, prng });
        const result = resolveArenaHazardAoE([tribute], { ...hazard, baseDamage: NIGHT_HAZARD_DAMAGE }, { prng });
        const isFatal = result.fallenTributeIds.length > 0;
        return {
          event: {
            eventCategory: "hazard",
            outcomeType: isFatal ? "death" : "wound",
            tributeIds: [tribute.id],
            killerIds: null,
            victimIds: isFatal ? [tribute.id] : null,
            stateDeltas: withStateBefore(result.stateDeltas, [tribute]),
            thematicContext: describeThreat({ ...hazard, type: "hazard" }, "Woken in the dark by", `It struck where ${name} was sleeping.`),
          },
          updatedTributes: [...result.updatedTributes.values()],
        };
      }
      case "shelter":
        return quiet(
          applyBiometricDelta(tribute, { sanityDelta: NIGHT_SHELTER_SANITY_RECOVERY }),
          `Hidden ${drawShelter()}.`,
          `${name} found a good hiding place, slept until dawn and was not disturbed.`
        );
      case "treatWounds":
        return quiet(
          consumeItem(medicine!.id, tribute).updatedTribute, // only possible with medicine
          `Hidden ${drawShelter()}.`,
          `${name} used the ${medicine!.name} on their injuries before trying to sleep.`,
          { itemsConsumed: [medicine!.name] }
        );
      case "meal":
        return quiet(
          consumeItem(food!.id, tribute).updatedTribute, // only possible with food
          `Hidden ${drawShelter()}.`,
          `${name} ate the ${food!.name} alone in the dark and slept a little better for it.`,
          { itemsConsumed: [food!.name] }
        );
      case "badDreams":
        return quiet(
          applyBiometricDelta(tribute, { sanityDelta: NIGHT_BAD_DREAMS_SANITY_PENALTY }),
          `Hidden ${drawShelter()}.`,
          `${name} was safe but could not rest: ${drawBadDream()} kept them awake.`
        );
      case "scavenge": {
        const item = synthesizeItem({ arenaName, arenaDescription, prng, tier: "common" });
        return quiet(
          claimItem(item, tribute),
          "Moving through the arena in the dark, while the others slept.",
          `${name} gave up on sleep, searched the area by night and found the ${item.name}.`,
          { itemsGained: [item.name] },
          { eventCategory: "forage", outcomeType: "loot" }
        );
      }
      case "lostItem": {
        const item = prng.pickOne(normalizeItems(tribute.inventory));
        const after = loseItem(item.id, tribute).updatedTribute;
        return quiet(
          applyBiometricDelta(after, { sanityDelta: NIGHT_LOST_ITEM_SANITY_PENALTY }),
          `Leaving a hiding place ${drawShelter()}.`,
          `${name} heard something come close, ran, and left the ${item.name} behind in the dark.`,
          { itemsLost: [item.name] },
          { eventCategory: "social", outcomeType: "flee" }
        );
      }
    }
  }

  /** The last two find each other in the dark. Both are awake. */
  function resolveFinalDuel(tributeA: EngineTribute, tributeB: EngineTribute): NightEncounter {
    const participants = [tributeA, tributeB];
    const clash = resolve1v1Clash(tributeA, tributeB, { prng, lethality, livingCount });
    return {
      event: {
        eventCategory: "combat",
        outcomeType: clash.isFatal ? "death" : clash.isStandoff ? "idle" : "wound",
        tributeIds: participants.map(({ id }) => id),
        killerIds: clash.isFatal ? [clash.victorId] : null,
        victimIds: clash.isFatal ? [clash.loserId] : null,
        stateDeltas: withStateBefore(clash.stateDeltas, participants),
        thematicContext: {
          locationDescription: "In the middle of the night, both wide awake, face to face.",
          outcomeSummary: `The last two tributes went looking for each other in the dark. ${clash.narrativeNotes}`,
        },
      },
      updatedTributes: [clash.updatedVictor, clash.updatedLoser],
    };
  }

  /** `prowler` is awake and moving, `sleeper` is not. */
  function resolvePair(prowler: EngineTribute, sleeper: EngineTribute): NightEncounter {
    const participants = [prowler, sleeper];
    const kind: PairKind = pickKind(NIGHT_ENCOUNTER_WEIGHTS.pair, {
      ambush: true,
      nearMiss: true,
      theft: sleeper.inventory.length > 0,
      sharedFire: livingCount >= NIGHT_TRUCE_MIN_LIVING,
    });

    const withoutDeath = (
      after: [EngineTribute, EngineTribute],
      outcome: Pick<EngineEventOutcome, "eventCategory" | "outcomeType">,
      locationDescription: string,
      outcomeSummary: string,
      details: Partial<TributeStateDelta>[] = []
    ): NightEncounter => ({
      event: {
        ...outcome,
        tributeIds: participants.map(({ id }) => id),
        killerIds: null,
        victimIds: null,
        stateDeltas: withStateBefore(
          Object.fromEntries(participants.map((before, i) => [before.id, changesOf(before, after[i], details[i])])),
          participants
        ),
        thematicContext: { locationDescription, outcomeSummary },
      },
      updatedTributes: after,
    });

    switch (kind) {
      case "ambush": {
        const clash = resolveNightAmbush(prowler, sleeper, { prng, lethality, livingCount });
        return {
          event: {
            eventCategory: "combat",
            outcomeType: clash.isFatal ? "death" : "wound",
            tributeIds: participants.map(({ id }) => id),
            killerIds: clash.isFatal ? [clash.victorId] : null,
            victimIds: clash.isFatal ? [clash.loserId] : null,
            stateDeltas: withStateBefore(clash.stateDeltas, participants),
            thematicContext: {
              locationDescription: `Where ${sleeper.name} was sleeping, ${drawShelter()}.`,
              outcomeSummary: clash.narrativeNotes,
            },
          },
          updatedTributes: [clash.updatedVictor, clash.updatedLoser],
        };
      }
      case "theft": {
        const item = prng.pickOne(normalizeItems(sleeper.inventory));
        const location = `Where ${sleeper.name} was sleeping, ${drawShelter()}.`;
        if (!prng.nextBoolean(NIGHT_THEFT_SUCCESS_CHANCE)) {
          return withoutDeath(
            [
              applyBiometricDelta(prowler, { sanityDelta: NIGHT_NEAR_MISS_SANITY_PENALTY }),
              applyBiometricDelta(sleeper, { sanityDelta: NIGHT_NEAR_MISS_SANITY_PENALTY }),
            ],
            { eventCategory: "combat", outcomeType: "flee" },
            location,
            `${prowler.name} reached for the ${item.name} of ${sleeper.name}, who woke up. ${prowler.name} ran off with nothing, and nobody was hurt.`
          );
        }
        const { updatedFrom, updatedTo } = stealItem(item.id, sleeper, prowler);
        return withoutDeath(
          [updatedTo, applyBiometricDelta(updatedFrom, { sanityDelta: NIGHT_THEFT_SANITY_PENALTY })],
          { eventCategory: "combat", outcomeType: "loot" },
          location,
          `${prowler.name} stole the ${item.name} from ${sleeper.name}, who noticed only in the morning. There was no fight.`,
          [{ itemsGained: [item.name] }, { itemsLost: [item.name] }]
        );
      }
      case "sharedFire":
        return withoutDeath(
          [
            applyBiometricDelta(prowler, { sanityDelta: NIGHT_SHARED_FIRE_SANITY_RECOVERY }),
            applyBiometricDelta(sleeper, { sanityDelta: NIGHT_SHARED_FIRE_SANITY_RECOVERY }),
          ],
          { eventCategory: "social", outcomeType: "idle" },
          `Together ${drawShelter()}.`,
          `${prowler.name} and ${sleeper.name} are not allies, but they agreed on a truce for one night, took turns to keep watch and parted at dawn.`
        );
      case "nearMiss":
        return withoutDeath(
          [
            applyBiometricDelta(prowler, { sanityDelta: NIGHT_NEAR_MISS_SANITY_PENALTY }),
            applyBiometricDelta(sleeper, { sanityDelta: NIGHT_NEAR_MISS_SANITY_PENALTY }),
          ],
          { eventCategory: "combat", outcomeType: "idle" },
          "Between two hiding places, in the middle of the night.",
          `${prowler.name} and ${sleeper.name} ${drawNearMiss()}. There was no fight.`
        );
    }
  }

  function resolveCamp(members: EngineTribute[]): NightEncounter {
    const patient = members.reduce((weakest, member) =>
      member.biometrics.survival < weakest.biometrics.survival ? member : weakest
    );
    const medic = members.find((member) => findItem(member, "medical"));
    const cook = members.find((member) => findItem(member, "sustenance"));

    const kind: CampKind = pickKind(NIGHT_ENCOUNTER_WEIGHTS.camp, {
      watch: true,
      talk: true,
      alarm: true,
      treatWounds: medic !== undefined && patient.biometrics.survival < NIGHT_CAMP_WOUND_THRESHOLD,
      meal: cook !== undefined,
    });

    const names = listNames(members);
    const consumed: Record<string, EngineItem> = {};
    const survivalGains: Record<string, number> = {};
    let sanityGain = NIGHT_CAMP_SANITY_RECOVERY;
    let outcomeSummary: string;

    switch (kind) {
      case "watch":
        outcomeSummary = `${names} took turns to keep watch, and ${members.length === 2 ? "both" : "all of them"} got some sleep.`;
        break;
      case "talk":
        outcomeSummary = `${names} ${drawCampTalk()}.`;
        break;
      case "alarm":
        sanityGain = NIGHT_CAMP_ALARM_SANITY_RECOVERY;
        outcomeSummary = `${names} ${drawCampAlarm()}. Nothing attacked them.`;
        break;
      case "treatWounds": {
        const medicine = findItem(medic!, "medical")!; // only possible with medicine
        consumed[medic!.id] = medicine;
        survivalGains[patient.id] = evaluateConsumableRecovery(medicine).survivalDelta;
        outcomeSummary =
          medic!.id === patient.id
            ? `${patient.name} used the ${medicine.name} on their own injuries while the others kept watch.`
            : `${medic!.name} used the ${medicine.name} to treat the injuries of ${patient.name}.`;
        break;
      }
      case "meal": {
        const food = findItem(cook!, "sustenance")!; // only possible with food
        consumed[cook!.id] = food;
        for (const member of members) survivalGains[member.id] = NIGHT_SHARED_MEAL_SURVIVAL_RECOVERY;
        outcomeSummary = `${cook!.name} shared the ${food.name} with the camp: ${names} all ate.`;
        break;
      }
    }

    const updatedTributes = members.map((member) => {
      const item = consumed[member.id];
      const updated = applyBiometricDelta(member, {
        survivalDelta: survivalGains[member.id] ?? 0,
        sanityDelta: sanityGain,
      });
      return item ? loseItem(item.id, updated).updatedTribute : updated;
    });

    return {
      event: {
        eventCategory: "social",
        outcomeType: "idle",
        tributeIds: members.map(({ id }) => id),
        killerIds: null,
        victimIds: null,
        stateDeltas: withStateBefore(
          Object.fromEntries(
            members.map((member, i) => {
              const item = consumed[member.id];
              return [member.id, changesOf(member, updatedTributes[i], item && { itemsConsumed: [item.name] })];
            })
          ),
          members
        ),
        thematicContext: {
          locationDescription: `In the camp the allies shared for the night, ${drawShelter()}.`,
          outcomeSummary,
        },
      },
      updatedTributes,
    };
  }

  return { resolveLone, resolvePair, resolveFinalDuel, resolveCamp };
}
