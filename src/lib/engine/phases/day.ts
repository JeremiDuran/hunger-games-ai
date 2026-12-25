/**
 * Hunger Games AI — Day Phase Resolver (Scouting, Foraging, Skirmishes, Sponsor Drops)
 * Procedural daytime resolution using slot-based encounter matchmaking and dynamic branches.
 */

import { BasePhaseResolver, PhaseContext, PhaseResolutionOutput } from "./types";
import {
  EngineTribute,
  EngineEventOutcome,
  TributeStateDelta,
  EncounterSlotFormation,
  EngineAlliance,
  EngineGameSettings,
  ItemCategory,
  ItemTier,
} from "../types";
import { createDeck, PRNG } from "../prng";
import { partitionTributesIntoEncounters } from "../matchmaker";
import { synthesizeItem } from "../items/synthesizer";
import { pickArenaHazard } from "../thematics/arena-synthesizer";
import { resolve1v1Clash, resolvePvEClash } from "../combat/calculus";
import { resolveFreeForAll } from "./free-for-all";
import { resolveGroupFight } from "./group-fight";
import { applyBiometricDelta } from "../biometrics";
import { describeThreat, withStateBefore } from "../event-context";
import { claimItem, consumeItem } from "../items/lifecycle";
import {
  calculateTributeAffinity,
  createAlliance,
  getTributeAlliance,
  canJoinAlliance,
  recruitTributeToAlliance,
  betrayAlliance,
  evaluateAllianceStrain,
  syncDegradedAlliances,
} from "../alliances";
import {
  DAY_ALLIES_SANITY_RECOVERY,
  DAY_BETRAYAL_CHANCE,
  SPONSOR_PROBABILITY_FAMINE,
  SPONSOR_PROBABILITY_STANDARD,
  SPONSOR_PROBABILITY_ABUNDANCE,
  MAX_SPONSOR_DROPS_PER_DAY_STANDARD,
  MAX_SPONSOR_DROPS_PER_DAY_ABUNDANCE,
} from "../constants";

const QUIET_MOMENTS = [
  "found a secure hiding place and rested",
  "climbed to a high spot and studied the arena",
  "watched other tributes from far away, and nobody noticed",
  "washed off the dirt and the blood, and sat down for a while",
  "set simple traps around a hiding place and waited",
  "followed the tracks of another tribute, then thought better of it",
  "found drinkable water and took all the time they needed",
  "spoke to the cameras and asked the sponsors for help",
  "slept for a few hours in a place that nobody else had found",
  "practised for the next fight, far away from everyone",
  "went over the way back to the Cornucopia and gave up on the idea",
  "moved to a safer part of the arena and saw nobody all day",
];

interface DayEncounterParams {
  /** At the start of the day. */
  livingCount: number;
  encounter: EncounterSlotFormation;
  updatedTributes: Map<string, EngineTribute>;
  updatedAlliances: Map<string, EngineAlliance>;
  fallenTributeIds: string[];
  eventCounter: number;
  gameId: string;
  dayNumber: number;
  settings: EngineGameSettings;
  prng: PRNG;
  arenaName: string;
  arenaDescription: string;
  drawQuietMoment: () => string;
}

export class DayPhaseResolver implements BasePhaseResolver {
  readonly phaseType = "day" as const;

  resolvePhase(context: PhaseContext): PhaseResolutionOutput {
    const {
      gameId,
      dayNumber,
      allTributes,
      alliances,
      settings,
      prng,
      arenaName,
      arenaDescription,
    } = context;

    const updatedTributes = new Map<string, EngineTribute>(allTributes);
    const updatedAlliances = new Map(alliances);
    const fallenTributeIds: string[] = [];
    const events: EngineEventOutcome[] = [];
    let eventCounter = 1;

    // Filter alive tributes at start of phase
    const aliveList = Array.from(updatedTributes.values()).filter(
      (t) => t.status === "alive"
    );

    if (aliveList.length === 0) {
      return { events, fallenTributeIds, updatedTributes, updatedAlliances };
    }

    // 1. Partition alive tributes into dynamic slot encounters
    const partition = partitionTributesIntoEncounters({
      gameId,
      dayNumber,
      phaseType: "day",
      aliveTributes: aliveList,
      alliances: updatedAlliances,
      settings,
      prng,
      arenaName,
      arenaDescription,
    });

    // 2. Resolve each slot encounter
    const drawQuietMoment = createDeck(prng, QUIET_MOMENTS);
    for (const encounter of partition.encounters) {
      const participantsBefore = encounter.tributeIds
        .map((id) => updatedTributes.get(id))
        .filter((t): t is EngineTribute => t !== undefined);
      const outcome = this.resolveDayEncounter({
        livingCount: aliveList.length,
        encounter,
        updatedTributes,
        updatedAlliances,
        fallenTributeIds,
        eventCounter: eventCounter++,
        gameId,
        dayNumber,
        settings,
        prng,
        arenaName,
        arenaDescription,
        drawQuietMoment,
      });

      if (outcome) {
        events.push({ ...outcome, stateDeltas: withStateBefore(outcome.stateDeltas, participantsBefore) });
      }
    }

    // 3. Roll for Daytime Sponsor Drops (rare Capitol gifts)
    if (settings.enableSponsorDrops) {
      const sponsorProb =
        settings.sponsorGenerosity === "abundance"
          ? SPONSOR_PROBABILITY_ABUNDANCE
          : settings.sponsorGenerosity === "famine"
          ? SPONSOR_PROBABILITY_FAMINE
          : SPONSOR_PROBABILITY_STANDARD;

      const maxDrops =
        settings.sponsorGenerosity === "abundance"
          ? MAX_SPONSOR_DROPS_PER_DAY_ABUNDANCE
          : MAX_SPONSOR_DROPS_PER_DAY_STANDARD;

      let dropsAwarded = 0;
      const livingTributes = prng.shuffle(
        Array.from(updatedTributes.values()).filter((t) => t.status === "alive")
      );

      for (const tribute of livingTributes) {
        if (dropsAwarded >= maxDrops) break;

        // Desperate or severely injured tributes attract extra Capitol sponsor sympathy
        const isDesperate =
          tribute.biometrics.survival < 40 ||
          tribute.biometrics.physicalTag === "critically_injured" ||
          tribute.biometrics.physicalTag === "wounded";
        const effectiveProb = isDesperate ? sponsorProb * 1.5 : sponsorProb;

        if (prng.nextBoolean(effectiveProb)) {
          // The gift joins the event the tribute already has, one gift per event.
          const eventIndex = events.findIndex((event) => event.tributeIds.includes(tribute.id));
          if (events[eventIndex].thematicContext?.sponsorGift) continue;

          const { updated, giftName, delta } = this.resolveSponsorDrop({ tribute, prng, arenaName, arenaDescription });
          updatedTributes.set(updated.id, updated);
          events[eventIndex] = addSponsorGift(events[eventIndex], giftName, delta);
          dropsAwarded++;
        }
      }
    }

    const finalAlliances = syncDegradedAlliances(
      updatedAlliances,
      updatedTributes,
      `phase-${gameId.slice(0, 6)}-d${dayNumber}`
    );

    return {
      events,
      fallenTributeIds,
      updatedTributes,
      updatedAlliances: finalAlliances,
    };
  }

  private resolveDayEncounter(params: DayEncounterParams): EngineEventOutcome | null {
    const {
      livingCount,
      encounter,
      updatedTributes,
      updatedAlliances,
      fallenTributeIds,
      eventCounter,
      gameId,
      dayNumber,
      settings,
      prng,
      arenaName,
      arenaDescription,
      drawQuietMoment,
    } = params;

    const participants = encounter.tributeIds
      .map((id) => updatedTributes.get(id))
      .filter((t): t is EngineTribute => t !== undefined && t.status === "alive");

    if (participants.length === 0) return null;
    const phaseId = `phase-${gameId.slice(0, 6)}-d${dayNumber}`;

    // -------------------------------------------------------------
    // Branch A: Solo Encounters (1 Tribute)
    // -------------------------------------------------------------
    if (participants.length === 1) {
      const tribute = participants[0];

      if (encounter.formationType === "solo_pve" && encounter.npcs.length > 0) {
        const npc = encounter.npcs[0];
        const pveResult = resolvePvEClash(
          [tribute],
          { name: npc.name, power: 45, threatLevel: npc.threatLevel },
          { prng }
        );

        for (const [id, updated] of pveResult.updatedTributes) {
          updatedTributes.set(id, updated);
        }
        fallenTributeIds.push(...pveResult.fallenTributeIds);

        return {
          eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
          eventOrder: eventCounter,
          eventCategory: npc.type === "mutt" ? "mutt" : "hazard",
          outcomeType: pveResult.fallenTributeIds.length > 0 ? "death" : "wound",
          tributeIds: [tribute.id],
          killerIds: null,
          victimIds: pveResult.fallenTributeIds.length > 0 ? pveResult.fallenTributeIds : null,
          stateDeltas: pveResult.stateDeltas,
          thematicContext: describeThreat(npc, "Alone against", pveResult.narrativeNotes),
        };
      }

      if (encounter.formationType === "solo_forage") {
        const isSuccess = prng.nextBoolean(0.7);
        if (isSuccess) {
          const loot = synthesizeItem({
            arenaDescription,
            arenaName,
            category: prng.pickWeighted(["sustenance", "medical", "tool"], [50, 30, 20]),
            tier: "common",
            prng,
          });

          let updated = claimItem(loot, tribute);
          // Eating fresh food restores survival
          updated = applyBiometricDelta(updated, { survivalDelta: 10, sanityDelta: 5 });
          updatedTributes.set(updated.id, updated);

          return {
            eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
            eventOrder: eventCounter,
            eventCategory: "forage",
            outcomeType: "loot",
            tributeIds: [tribute.id],
            killerIds: null,
            victimIds: null,
            stateDeltas: {
              [tribute.id]: {
                tributeId: tribute.id,
                survivalDelta: 10,
                sanityDelta: 5,
                itemsGained: [loot.name],
                narrativeNotes: `${tribute.name} foraged and secured ${loot.name}.`,
              },
            },
            thematicContext: {
              itemDiscovered: loot.name,
              locationDescription: "Searching the arena for survival resources.",
            },
          };
        }

        // Foraging mishap
        const updated = applyBiometricDelta(tribute, { survivalDelta: -8, sanityDelta: -5 });
        updatedTributes.set(updated.id, updated);

        return {
          eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
          eventOrder: eventCounter,
          eventCategory: "forage",
          outcomeType: "wound",
          tributeIds: [tribute.id],
          killerIds: null,
          victimIds: null,
          stateDeltas: {
            [tribute.id]: {
              tributeId: tribute.id,
              survivalDelta: -8,
              sanityDelta: -5,
              narrativeNotes: `${tribute.name} suffered a mishap while foraging in rough terrain.`,
            },
          },
          thematicContext: {
            locationDescription: "Struggling across difficult, unstable ground.",
          },
        };
      }

      if (encounter.formationType === "solo_mishap") {
        const hazard = pickArenaHazard({ arenaName, arenaDescription, prng });
        const hazardDamage = prng.nextInt(15, 30);
        // Procedural fatality: Survival influences the probability of failing to survive the mishap
        const survivalVulnerability = (100 - tribute.biometrics.survival) / 100;
        const mishapFatalProb = Math.min(0.65, 0.10 + survivalVulnerability * 0.45);
        const isFatal = prng.nextBoolean(mishapFatalProb);

        const updated: EngineTribute = {
          ...applyBiometricDelta(tribute, {
            survivalDelta: isFatal ? -(tribute.biometrics.survival - 1) : -hazardDamage,
            sanityDelta: -20,
            overridePhysicalTag: isFatal ? "fatal" : undefined,
          }),
          status: isFatal ? "dead" : tribute.status,
        };

        updatedTributes.set(updated.id, updated);
        if (isFatal) {
          fallenTributeIds.push(tribute.id);
        }

        return {
          eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
          eventOrder: eventCounter,
          eventCategory: "hazard",
          outcomeType: isFatal ? "death" : "wound",
          tributeIds: [tribute.id],
          killerIds: null,
          victimIds: isFatal ? [tribute.id] : null,
          stateDeltas: {
            [tribute.id]: {
              tributeId: tribute.id,
              survivalDelta: isFatal ? -(tribute.biometrics.survival - 1) : -hazardDamage,
              sanityDelta: -20,
              isFatal,
              narrativeNotes: isFatal
                ? `${tribute.name} was caught in ${hazard.name} and died of the injuries.`
                : `${tribute.name} was caught in ${hazard.name} and got away with severe injuries.`,
            },
          },
          thematicContext: {
            hazardName: hazard.name,
            locationDescription: hazard.description,
          },
        };
      }

      // Default solo rest
      const updated = applyBiometricDelta(tribute, { survivalDelta: 5, sanityDelta: 8 });
      updatedTributes.set(updated.id, updated);

      return {
        eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
        eventOrder: eventCounter,
        eventCategory: "social",
        outcomeType: "idle",
        tributeIds: [tribute.id],
        killerIds: null,
        victimIds: null,
        stateDeltas: {
          [tribute.id]: {
            tributeId: tribute.id,
            survivalDelta: 5,
            sanityDelta: 8,
            narrativeNotes: `${tribute.name} ${drawQuietMoment()}.`,
          },
        },
        thematicContext: {
          locationDescription: "Alone, away from the other tributes.",
        },
      };
    }

    // -------------------------------------------------------------
    // Branch B: Duo Formations (2 Tributes)
    // -------------------------------------------------------------
    if (participants.length === 2) {
      const [t1, t2] = participants;

      if (encounter.formationType === "coop_pve_2" && encounter.npcs.length > 0) {
        const npc = encounter.npcs[0];
        const pveResult = resolvePvEClash(
          [t1, t2],
          { name: npc.name, power: 65, threatLevel: npc.threatLevel },
          { prng }
        );

        for (const [id, updated] of pveResult.updatedTributes) {
          updatedTributes.set(id, updated);
        }
        fallenTributeIds.push(...pveResult.fallenTributeIds);

        return {
          eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
          eventOrder: eventCounter,
          eventCategory: npc.type === "mutt" ? "mutt" : "hazard",
          outcomeType: pveResult.fallenTributeIds.length > 0 ? "death" : "wound",
          tributeIds: [t1.id, t2.id],
          killerIds: null,
          victimIds: pveResult.fallenTributeIds.length > 0 ? pveResult.fallenTributeIds : null,
          stateDeltas: pveResult.stateDeltas,
          thematicContext: describeThreat(npc, "Side by side against", pveResult.narrativeNotes),
        };
      }

      if (encounter.formationType === "allied_camp_2") return this.resolveAlliesTogether(params, participants);

      if (encounter.formationType === "peaceful_encounter_2") {
        const affinity = calculateTributeAffinity(t1, t2);
        const existingA1 = getTributeAlliance(updatedAlliances, t1.id);
        const existingA2 = getTributeAlliance(updatedAlliances, t2.id);
        const totalAlive = Array.from(updatedTributes.values()).filter((t) => t.status === "alive").length;

        // Case 1: Both unallied -> form new duo if affinity is high
        if (!existingA1 && !existingA2 && affinity >= 50 && prng.nextBoolean(0.65)) {
          const allianceName =
            t1.district === t2.district ? `District ${t1.district} Duo` : "Survival Pact";
          const newAlliance = createAlliance(gameId, [t1.id, t2.id], null, undefined, allianceName);
          updatedAlliances.set(newAlliance.id, newAlliance);

          const up1 = applyBiometricDelta(t1, { sanityDelta: 15 });
          const up2 = applyBiometricDelta(t2, { sanityDelta: 15 });
          updatedTributes.set(up1.id, up1);
          updatedTributes.set(up2.id, up2);

          return {
            eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
            eventOrder: eventCounter,
            eventCategory: "social",
            outcomeType: "alliance",
            tributeIds: [t1.id, t2.id],
            killerIds: null,
            victimIds: null,
            stateDeltas: {
              [t1.id]: { tributeId: t1.id, survivalDelta: 0, sanityDelta: 15 },
              [t2.id]: { tributeId: t2.id, survivalDelta: 0, sanityDelta: 15 },
            },
            thematicContext: {
              outcomeSummary: `${t1.name} and ${t2.name} agreed to form a mutual survival pact.`,
            },
          };
        }

        // Case 2: T1 allied, T2 unallied -> recruit T2 into T1's alliance if permitted by size limits
        if (existingA1 && !existingA2 && canJoinAlliance(existingA1, t2, totalAlive) && affinity >= 60 && prng.nextBoolean(0.5)) {
          const expandedAlliance = recruitTributeToAlliance(existingA1, t2.id);
          updatedAlliances.set(expandedAlliance.id, expandedAlliance);

          const up2 = applyBiometricDelta(t2, { sanityDelta: 15 });
          updatedTributes.set(up2.id, up2);

          return {
            eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
            eventOrder: eventCounter,
            eventCategory: "social",
            outcomeType: "alliance",
            tributeIds: [t1.id, t2.id],
            killerIds: null,
            victimIds: null,
            stateDeltas: {
              [t2.id]: { tributeId: t2.id, survivalDelta: 0, sanityDelta: 15 },
            },
            thematicContext: {
              outcomeSummary: `${t2.name} was recruited into ${t1.name}'s alliance (${existingA1.name ?? "Pack"}).`,
            },
          };
        }

        return {
          eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
          eventOrder: eventCounter,
          eventCategory: "social",
          outcomeType: "idle",
          tributeIds: [t1.id, t2.id],
          killerIds: null,
          victimIds: null,
          stateDeltas: {},
          thematicContext: {
            outcomeSummary: `${t1.name} and ${t2.name} crossed paths and cautiously separated without violence.`,
          },
        };
      }

      // Default 1v1 duel
      const clash = resolve1v1Clash(t1, t2, {
        prng,
        livingCount,
        lethality: settings.combatLethality,
      });

      updatedTributes.set(clash.updatedVictor.id, clash.updatedVictor);
      updatedTributes.set(clash.updatedLoser.id, clash.updatedLoser);

      if (clash.isFatal) {
        fallenTributeIds.push(clash.updatedLoser.id);
      }

      return {
        eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
        eventOrder: eventCounter,
        eventCategory: "combat",
        outcomeType: clash.isFatal ? "death" : clash.isStandoff ? "idle" : "wound",
        tributeIds: [t1.id, t2.id],
        killerIds: clash.isFatal ? [clash.victorId] : null,
        victimIds: clash.isFatal ? [clash.loserId] : null,
        stateDeltas: clash.stateDeltas,
        thematicContext: {
          outcomeSummary: clash.narrativeNotes,
        },
      };
    }

    // -------------------------------------------------------------
    // Branch C: Multi-Tribute Formations (3 or 4 Tributes)
    // -------------------------------------------------------------
    if (encounter.npcs.length > 0) {
      const npc = encounter.npcs[0];
      const pveResult = resolvePvEClash(
        participants,
        { name: npc.name, power: 80, threatLevel: npc.threatLevel },
        { prng }
      );

      for (const [id, updated] of pveResult.updatedTributes) {
        updatedTributes.set(id, updated);
      }
      fallenTributeIds.push(...pveResult.fallenTributeIds);

      return {
        eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
        eventOrder: eventCounter,
        eventCategory: npc.type === "mutt" ? "mutt" : "hazard",
        outcomeType: pveResult.fallenTributeIds.length > 0 ? "death" : "wound",
        tributeIds: participants.map((p) => p.id),
        killerIds: null,
        victimIds: pveResult.fallenTributeIds.length > 0 ? pveResult.fallenTributeIds : null,
        stateDeltas: pveResult.stateDeltas,
        thematicContext: describeThreat(npc, "Several tributes against", pveResult.narrativeNotes),
      };
    }

    if (encounter.factions.length === 1) return this.resolveAlliesTogether(params, participants);

    if (encounter.factions.length === participants.length) {
      const result = resolveFreeForAll(participants, { prng, livingCount, lethality: settings.combatLethality });
      for (const tribute of result.updatedTributes) updatedTributes.set(tribute.id, tribute);
      fallenTributeIds.push(...result.victimIds);
      const isDraw = Object.values(result.stateDeltas).every(({ fightResult }) => fightResult === "draw");

      return {
        eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
        eventOrder: eventCounter,
        eventCategory: "combat",
        outcomeType: result.victimIds.length > 0 ? "death" : isDraw ? "idle" : "wound",
        tributeIds: participants.map(({ id }) => id),
        killerIds: result.killerIds.length > 0 ? result.killerIds : null,
        victimIds: result.victimIds.length > 0 ? result.victimIds : null,
        stateDeltas: result.stateDeltas,
        thematicContext: {
          locationDescription: "Where several tributes ran into each other, everyone against everyone.",
          outcomeSummary: result.narrativeNotes,
        },
      };
    }

    // Two sides fight, one tribute each. The others react: partners help, run or freeze, outsiders keep out of it.
    const sides = prng.shuffle(encounter.factions).map(({ tributeIds }) => participants.filter((p) => tributeIds.includes(p.id)));
    const [fighterA, fighterB] = sides.slice(0, 2).map((side) => prng.pickOne(side));
    const bystanders = participants
      .filter((p) => p !== fighterA && p !== fighterB)
      .map((tribute) => ({ tribute, partner: [fighterA, fighterB].find((_, i) => sides[i].includes(tribute)) }));

    const { clash, ...result } = resolveGroupFight({
      fighterA,
      fighterB,
      bystanders,
      alliances: updatedAlliances,
      phaseId,
      prng,
      fight: (helpForA, helpForB) =>
        resolve1v1Clash(fighterA, fighterB, { prng, livingCount, lethality: settings.combatLethality, helpForA, helpForB }),
    });
    for (const tribute of result.updatedTributes) updatedTributes.set(tribute.id, tribute);
    for (const alliance of result.updatedAlliances) updatedAlliances.set(alliance.id, alliance);
    if (clash.isFatal) fallenTributeIds.push(clash.loserId);

    return {
      eventId: `event-${gameId.slice(0, 6)}-d-${eventCounter}`,
      eventOrder: eventCounter,
      eventCategory: "combat",
      outcomeType: clash.isFatal ? "death" : clash.isStandoff ? "idle" : "wound",
      tributeIds: [fighterA, fighterB, ...bystanders.map(({ tribute }) => tribute)].map(({ id }) => id),
      killerIds: clash.isFatal ? [clash.victorId] : null,
      victimIds: clash.isFatal ? [clash.loserId] : null,
      stateDeltas: result.stateDeltas,
      thematicContext: {
        locationDescription: "Where several tributes ran into each other.",
        outcomeSummary: clash.narrativeNotes,
      },
    };
  }

  /** Allies spend the day together, unless one of them turns on another. */
  private resolveAlliesTogether(params: DayEncounterParams, participants: EngineTribute[]): EngineEventOutcome {
    const { updatedTributes, updatedAlliances, fallenTributeIds, eventCounter, gameId, dayNumber, settings, prng, livingCount } = params;
    const eventId = `event-${gameId.slice(0, 6)}-d-${eventCounter}`;
    const phaseId = `phase-${gameId.slice(0, 6)}-d${dayNumber}`;

    // Undefined when the alliance ended earlier today, somewhere else.
    const alliance = getTributeAlliance(updatedAlliances, participants[0].id);
    if (alliance) {
      const strain = evaluateAllianceStrain(alliance, updatedTributes, livingCount, { settings, prng });

      // The traitor or the target can be a member who is somewhere else today.
      const betrayer = participants.find((p) => p.id === strain.potentialBetrayerId);

      if (strain.shouldBetray && betrayer && prng.nextBoolean(DAY_BETRAYAL_CHANCE)) {
        const others = participants.filter((p) => p !== betrayer);
        const victim = others.find((p) => p.id === strain.potentialVictimId) ?? prng.pickOne(others);
        const witnesses = others.filter((p) => p !== victim);

        const { clash, ...result } = resolveGroupFight({
          fighterA: betrayer,
          fighterB: victim,
          bystanders: witnesses.map((tribute) => ({ tribute, partner: victim })),
          alliances: updatedAlliances,
          phaseId,
          prng,
          fight: (_, helpForB) =>
            resolve1v1Clash(betrayer, victim, { prng, livingCount, lethality: settings.combatLethality, isAmbush: true, helpForB }),
        });
        for (const tribute of result.updatedTributes) updatedTributes.set(tribute.id, tribute);
        if (clash.isFatal) fallenTributeIds.push(clash.loserId);
        // A betrayal ends the alliance for everyone, also for those who stayed.
        updatedAlliances.set(alliance.id, betrayAlliance(alliance, betrayer.id, phaseId));

        return {
          eventId,
          eventOrder: eventCounter,
          eventCategory: "social",
          outcomeType: clash.isFatal ? "death" : clash.isStandoff ? "idle" : "wound",
          tributeIds: [betrayer, victim, ...witnesses].map(({ id }) => id),
          killerIds: clash.isFatal ? [clash.victorId] : null,
          victimIds: clash.isFatal ? [clash.loserId] : null,
          stateDeltas: result.stateDeltas,
          thematicContext: {
            locationDescription: "While the allies scouted together by day.",
            outcomeSummary: `${betrayer.name} turned on their ally ${victim.name}. ${clash.narrativeNotes}`,
          },
        };
      }
    }

    const stateDeltas: Record<string, TributeStateDelta> = {};
    for (const tribute of participants) {
      updatedTributes.set(tribute.id, applyBiometricDelta(tribute, { sanityDelta: DAY_ALLIES_SANITY_RECOVERY }));
      stateDeltas[tribute.id] = { tributeId: tribute.id, survivalDelta: 0, sanityDelta: DAY_ALLIES_SANITY_RECOVERY };
    }
    return {
      eventId,
      eventOrder: eventCounter,
      eventCategory: "social",
      outcomeType: "idle",
      tributeIds: participants.map(({ id }) => id),
      killerIds: null,
      victimIds: null,
      stateDeltas,
      thematicContext: { locationDescription: "Allies scouting together in relative safety." },
    };
  }

  private resolveSponsorDrop(params: {
    tribute: EngineTribute;
    prng: PRNG;
    arenaName: string;
    arenaDescription: string;
  }): { updated: EngineTribute; giftName: string; delta: TributeStateDelta } {
    const { tribute, prng, arenaName, arenaDescription } = params;

    const needsMedical =
      tribute.biometrics.survival < 40 ||
      tribute.biometrics.physicalTag === "critically_injured" ||
      tribute.biometrics.physicalTag === "wounded";

    const sponsorCategory: ItemCategory = needsMedical
      ? "medical"
      : (prng.pickWeighted(["sustenance", "weapon", "armor", "tool"], [40, 25, 20, 15]) as ItemCategory);

    const tier: ItemTier = prng.pickWeighted(["uncommon", "rare", "legendary"], [60, 30, 10]) as ItemTier;

    const sponsorItem = synthesizeItem({
      arenaDescription,
      arenaName,
      category: sponsorCategory,
      tier,
      prng,
    });

    let updated = claimItem(sponsorItem, tribute);

    // If medical or sustenance, auto-consume if injured
    const isConsumed = (sponsorCategory === "medical" || sponsorCategory === "sustenance") && needsMedical;
    if (isConsumed) {
      updated = consumeItem(sponsorItem.id, updated).updatedTribute;
    }

    return {
      updated,
      giftName: sponsorItem.name,
      delta: {
        tributeId: tribute.id,
        survivalDelta: updated.biometrics.survival - tribute.biometrics.survival,
        sanityDelta: updated.biometrics.sanity - tribute.biometrics.sanity,
        itemsGained: [sponsorItem.name],
        itemsConsumed: isConsumed ? [sponsorItem.name] : undefined,
        narrativeNotes: `Afterwards a silver Capitol parachute brought ${sponsorItem.name} to ${tribute.name}${isConsumed ? ", who used it at once" : ""}.`,
      },
    };
  }
}

/** Adds a gift to the event of the tribute who receives it. A quiet rest becomes the event of the gift itself. */
function addSponsorGift(event: EngineEventOutcome, giftName: string, gift: TributeStateDelta): EngineEventOutcome {
  const current = event.stateDeltas[gift.tributeId];
  const isQuiet = event.tributeIds.length === 1 && event.outcomeType === "idle";
  const merged: TributeStateDelta = {
    ...current,
    survivalDelta: current.survivalDelta + gift.survivalDelta,
    sanityDelta: current.sanityDelta + gift.sanityDelta,
    itemsGained: [...(current.itemsGained ?? []), ...(gift.itemsGained ?? [])],
    itemsConsumed: [...(current.itemsConsumed ?? []), ...(gift.itemsConsumed ?? [])],
    narrativeNotes: [current.narrativeNotes, gift.narrativeNotes].filter(Boolean).join(" "),
  };

  return {
    ...event,
    ...(isQuiet && { eventCategory: "sponsor", outcomeType: "loot" }),
    stateDeltas: { ...event.stateDeltas, [gift.tributeId]: merged },
    thematicContext: { ...event.thematicContext, sponsorGift: giftName },
  };
}
