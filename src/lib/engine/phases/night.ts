/**
 * Hunger Games AI — Night Phase Resolver (Camps, Lone Tributes, Night Mutts)
 * Procedural night cycle evaluating camps, lone tributes (see night-encounters.ts), and nocturnal threats.
 */

import { BasePhaseResolver, PhaseContext, PhaseResolutionOutput } from "./types";
import {
  EngineTribute,
  EngineEventOutcome,
  EngineAlliance,
  TributeStateDelta,
} from "../types";
import { pickArenaNpc } from "../thematics/npc-generator";
import {
  FINALE_NIGHT_DUEL_CHANCE,
  FINALE_TRIBUTE_COUNT,
  NIGHT_PAIR_CHANCE,
} from "../constants";
import {
  getTributeAlliance,
  evaluateAllianceStrain,
  betrayAlliance,
  dissolveAlliance,
  syncDegradedAlliances,
} from "../alliances";
import { resolve1v1Clash, resolvePvEClash } from "../combat/calculus";
import { resolveNightAmbush } from "../combat/phase-calculus";
import { describeThreat, withStateBefore } from "../event-context";
import { pickBehavior, type BehaviorTag } from "../behaviors";
import { resolveGroupFight } from "./group-fight";
import { createNight, type NightEncounter } from "./night-encounters";

export class NightPhaseResolver implements BasePhaseResolver {
  readonly phaseType = "night" as const;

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
    const updatedAlliances = new Map<string, EngineAlliance>(alliances);
    const fallenTributeIds: string[] = [];
    const events: EngineEventOutcome[] = [];

    const livingTributes = Array.from(updatedTributes.values()).filter(
      (t) => t.status === "alive"
    );

    if (livingTributes.length === 0) {
      return { events, fallenTributeIds, updatedTributes, updatedAlliances };
    }

    const livingCount = livingTributes.length;
    const isFinale = livingCount <= FINALE_TRIBUTE_COUNT;
    const night = createNight({
      prng,
      arenaName,
      arenaDescription,
      lethality: settings.combatLethality,
      hasHazards: settings.enableDisasters,
      livingCount,
    });

    const addEvent = (event: Omit<EngineEventOutcome, "eventId" | "eventOrder">) => {
      const eventOrder = events.length + 1;
      events.push({ eventId: `event-${gameId.slice(0, 6)}-night-${eventOrder}`, eventOrder, ...event });
    };

    const addEncounter = ({ event, updatedTributes: changed }: NightEncounter) => {
      addEvent(event);
      for (const tribute of changed) {
        updatedTributes.set(tribute.id, tribute);
        if (tribute.status === "dead") fallenTributeIds.push(tribute.id);
      }
    };

    // 1. Camps of active alliances
    const processedTributeIds = new Set<string>();
    const loners: EngineTribute[] = [];

    for (const tribute of livingTributes) {
      if (processedTributeIds.has(tribute.id)) continue;

      const alliance = getTributeAlliance(updatedAlliances, tribute.id);

      if (alliance && alliance.status === "active") {
        const allyMembers = alliance.tributeIds
          .map((id) => updatedTributes.get(id))
          .filter((t): t is EngineTribute => t !== undefined && t.status === "alive");

        if (allyMembers.length >= 2) {
          // Check for Alliance Strain / Betrayal before settling into camp
          const strain = evaluateAllianceStrain(
            alliance,
            updatedTributes,
            livingTributes.length,
            { settings, prng }
          );

          if (strain.shouldBetray && strain.potentialBetrayerId && prng.nextBoolean(0.75)) {
            // Betrayal clash in the camp: Stealth nocturnal ambush
            const betrayer = updatedTributes.get(strain.potentialBetrayerId)!;
            const victimId =
              strain.potentialVictimId ??
              allyMembers.find((m) => m.id !== betrayer.id)?.id;
            const victim = victimId ? updatedTributes.get(victimId) : undefined;

            if (victim) {
              const phaseId = `phase-${gameId.slice(0, 6)}-d${dayNumber}`;
              const witnesses = allyMembers.filter((m) => m.id !== betrayer.id && m.id !== victim.id);
              const { clash: betrayalClash, ...result } = resolveGroupFight({
                fighterA: betrayer,
                fighterB: victim,
                bystanders: witnesses.map((tribute) => ({ tribute, partner: victim })),
                alliances: updatedAlliances,
                phaseId,
                prng,
                // Between the last two, the victim sees it coming.
                fight: (_, helpForDefender) =>
                  isFinale
                    ? resolve1v1Clash(betrayer, victim, { prng, livingCount, lethality: settings.combatLethality })
                    : resolveNightAmbush(betrayer, victim, { prng, livingCount, lethality: settings.combatLethality, helpForDefender }),
              });
              for (const updated of result.updatedTributes) updatedTributes.set(updated.id, updated);

              if (betrayalClash.isFatal) {
                fallenTributeIds.push(betrayalClash.updatedLoser.id);
              }

              // A betrayal ends the alliance for everyone, also for those who stayed.
              updatedAlliances.set(alliance.id, betrayAlliance(alliance, betrayer.id, phaseId));

              const reasonText =
                strain.reason === "paranoid_breakdown"
                  ? `Overcome with paranoid terror, ${betrayer.name} turned on their ally ${victim.name}.`
                  : isFinale
                  ? `Only the two allies were left. ${betrayer.name} turned on ${victim.name}, who was awake and had expected it.`
                  : `With few tributes left, ${betrayer.name} betrayed their ally ${victim.name}.`;

              addEvent({
                eventCategory: "social",
                outcomeType: betrayalClash.isFatal ? "death" : betrayalClash.isStandoff ? "idle" : "wound",
                tributeIds: [betrayer, victim, ...witnesses].map((m) => m.id),
                killerIds: betrayalClash.isFatal ? [betrayalClash.victorId] : null,
                victimIds: betrayalClash.isFatal ? [betrayalClash.loserId] : null,
                stateDeltas: withStateBefore(result.stateDeltas, [betrayer, victim, ...witnesses]),
                thematicContext: {
                  locationDescription: "In the camp the allies shared for the night.",
                  outcomeSummary: `${reasonText} ${betrayalClash.narrativeNotes}`,
                },
              });

              allyMembers.forEach((m) => processedTributeIds.add(m.id));
              continue;
            }
          }

          if (strain.shouldDissolve && strain.reason === "peaceful_drift") {
            // Peaceful dissolution due to low cohesion / irreconcilable friction
            const updatedAlliance = dissolveAlliance(
              alliance,
              `phase-${gameId.slice(0, 6)}-d${dayNumber}`
            );
            updatedAlliances.set(updatedAlliance.id, updatedAlliance);

            const partings: Record<string, TributeStateDelta> = {};
            const usedTags: BehaviorTag[] = [];
            for (const member of allyMembers) {
              const behavior = pickBehavior("parting", member, usedTags, prng);
              usedTags.push(behavior);
              partings[member.id] = { tributeId: member.id, survivalDelta: 0, sanityDelta: 0, behavior };
            }

            addEvent({
              eventCategory: "social",
              outcomeType: "idle",
              tributeIds: allyMembers.map((m) => m.id),
              killerIds: null,
              victimIds: null,
              stateDeltas: withStateBefore(partings, allyMembers),
              thematicContext: {
                locationDescription: "In the camp the allies shared for the night.",
                outcomeSummary: `Tensions and mutual distrust reached a breaking point. ${allyMembers.map((m) => m.name).join(" and ")} dissolved their alliance and parted ways into the dark.`,
              },
            });

            allyMembers.forEach((m) => processedTributeIds.add(m.id));
            continue;
          }

          addEncounter(night.resolveCamp(allyMembers));
          allyMembers.forEach((m) => processedTributeIds.add(m.id));
          continue;
        }
      }

      loners.push(tribute);
    }

    // 2. Everyone without a camp. In random order, because the roster is sorted by district.
    const waiting = prng.shuffle(loners);
    if (isFinale && waiting.length === 2 && prng.nextBoolean(FINALE_NIGHT_DUEL_CHANCE)) {
      const [first, second] = waiting.splice(0);
      addEncounter(night.resolveFinalDuel(first, second));
    }
    for (let tribute = waiting.pop(); tribute; tribute = waiting.pop()) {
      // Check for Night Mutt Stalker Attack
      const canMuttAttack =
        settings.enableMuttations &&
        (settings.muttationTiming === "night_stalkers" || livingTributes.length <= 3);

      if (canMuttAttack && prng.nextBoolean(0.2)) {
        const mutt = pickArenaNpc({ settings, arenaName, arenaDescription, prng });

        const stalkerResult = resolvePvEClash(
          [tribute],
          { name: mutt.name, power: 50, threatLevel: "moderate" },
          { prng }
        );

        for (const [id, updated] of stalkerResult.updatedTributes) {
          updatedTributes.set(id, updated);
        }

        if (stalkerResult.fallenTributeIds.length > 0) {
          fallenTributeIds.push(...stalkerResult.fallenTributeIds);
        }

        addEvent({
          eventCategory: "mutt",
          outcomeType: stalkerResult.fallenTributeIds.length > 0 ? "death" : "wound",
          tributeIds: [tribute.id],
          killerIds: null,
          victimIds: stalkerResult.fallenTributeIds.length > 0 ? stalkerResult.fallenTributeIds : null,
          stateDeltas: withStateBefore(stalkerResult.stateDeltas, [tribute]),
          thematicContext: describeThreat(
            { ...mutt, type: "mutt" },
            "Stalked in the pitch darkness by",
            stalkerResult.narrativeNotes
          ),
        });
        continue;
      }

      // The last two meet only awake, see above.
      if (waiting.length > 0 && !isFinale && prng.nextBoolean(NIGHT_PAIR_CHANCE)) {
        // The healthier one is up and about, the other one sleeps.
        const pair = [tribute, waiting.pop()!].sort((a, b) => b.biometrics.survival - a.biometrics.survival);
        addEncounter(night.resolvePair(pair[0], pair[1]));
      } else {
        addEncounter(night.resolveLone(tribute));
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
}
