/**
 * Hunger Games AI — Dynamic Slot-Based Partitioner & Matchmaker
 * Partitions alive tributes into narrative encounters of 1 to 4 tributes and 0 to 2 NPCs.
 * Enforces strict mathematical coverage invariants and the Dual Alliance Model.
 */

import { PRNG } from "./prng";
import {
  EngineTribute,
  EngineAlliance,
  EncounterSlotFormation,
  EncounterType,
  NPCCombatant,
  EventCategory,
  MatchmakerContext,
  MatchmakerPartitionResult,
} from "./types";
import { pickArenaHazard } from "./thematics/arena-synthesizer";
import { pickArenaNpc } from "./thematics/npc-generator";
import {
  getTributeAlliance,
  calculateTributeAffinity,
  SPONTANEOUS_TRUCE_AFFINITY_THRESHOLD,
} from "./alliances";
import {
  ALLIES_TOGETHER_CHANCE,
  DAY_GROUP_SIZES,
  DAY_GROUP_SIZE_WEIGHTS,
  MAX_NPC_SLOTS_PER_EVENT,
  CLIMAX_MUTTATION_TRIGGER_COUNT,
  CLIMAX_MUTTATION_CHANCE,
  FINALE_NPC_CHANCE,
  FINALE_TRIBUTE_COUNT,
  FINALE_TRUCE_FACTOR,
  DAY_MUTTATION_CHANCE,
  SAME_DISTRICT_TRUCE_PROBABILITY,
  CROSS_DISTRICT_TRUCE_PROBABILITY,
} from "./constants";

// ==========================================
// Core Matchmaker Implementation
// ==========================================

/**
 * Main entry point: Partitions all alive tributes into valid slot encounters for a given phase.
 */
export function partitionTributesIntoEncounters(
  context: MatchmakerContext
): MatchmakerPartitionResult {
  const {
    gameId,
    dayNumber,
    phaseType,
    aliveTributes,
    alliances,
    settings,
    prng,
    arenaName,
    arenaDescription,
  } = context;

  // Filter strictly to alive tributes
  const activeTributes = aliveTributes.filter((t) => t.status === "alive");

  if (activeTributes.length === 0) {
    return { encounters: [], unmatchedTributes: [] };
  }

  // Edge case: Sole survivor
  if (activeTributes.length === 1) {
    const victor = activeTributes[0];
    const victorEncounter: EncounterSlotFormation = {
      id: `encounter-${gameId.slice(0, 6)}-p${dayNumber}-1`,
      encounterOrder: 1,
      formationType: "solo_rest",
      category: "social",
      tributeIds: [victor.id],
      npcs: [],
      factions: [
        {
          id: `faction-${victor.id.slice(0, 8)}`,
          name: victor.name,
          tributeIds: [victor.id],
        },
      ],
      thematicContext: {
        locationDescription: "Standing alone over the arena grounds as the lone survivor.",
      },
    };
    return {
      encounters: [victorEncounter],
      unmatchedTributes: [],
    };
  }

  const tributeGroups = groupTributes(activeTributes, alliances, prng);

  // Construct encounter formations with factions, encounter types, and NPCs
  let encounterIndex = 1;
  const encounters: EncounterSlotFormation[] = [];

  for (const group of tributeGroups) {
    const formation = buildEncounterFormation({
      group,
      encounterOrder: encounterIndex++,
      gameId,
      dayNumber,
      phaseType,
      totalAliveCount: activeTributes.length,
      alliances,
      settings,
      prng,
      arenaName,
      arenaDescription,
    });
    encounters.push(formation);
  }

  // Safety check for unmatched tributes
  const matchedIds = new Set(encounters.flatMap((e) => e.tributeIds));
  const unmatchedTributes = activeTributes.filter((t) => !matchedIds.has(t.id));

  return {
    encounters,
    unmatchedTributes,
  };
}

// ==========================================
// Helper: Who Meets Whom
// ==========================================

/**
 * Splits the tributes into the groups that share an event. The size of a group is drawn first, so that the
 * mix of events is the same for every alliance dynamic. Allies are often together, but not always.
 */
export function groupTributes(
  tributes: EngineTribute[],
  alliances: Map<string, EngineAlliance>,
  prng: PRNG
): EngineTribute[][] {
  // The last two always meet.
  if (tributes.length === 2) return [[...tributes]];

  const groups: EngineTribute[][] = [];
  let remaining = prng.shuffle(tributes);

  while (remaining.length > 0) {
    const [first, ...others] = remaining;
    const group = [first];
    const size = prng.pickWeighted(DAY_GROUP_SIZES, DAY_GROUP_SIZE_WEIGHTS);
    const allyIds = getTributeAlliance(alliances, first.id)?.tributeIds ?? [];

    while (group.length < size && others.length > 0) {
      const allyIndex = prng.nextBoolean(ALLIES_TOGETHER_CHANCE) ? others.findIndex(({ id }) => allyIds.includes(id)) : -1;
      group.push(...others.splice(Math.max(allyIndex, 0), 1));
    }
    groups.push(group);
    remaining = others;
  }

  return groups;
}

// ==========================================
// Helper: Encounter Formation Builder
// ==========================================

interface BuildFormationParams {
  group: EngineTribute[];
  encounterOrder: number;
  gameId: string;
  dayNumber: number;
  phaseType: string;
  totalAliveCount: number;
  alliances: Map<string, EngineAlliance>;
  settings: MatchmakerContext["settings"];
  prng: PRNG;
  arenaName?: string;
  arenaDescription?: string;
}

function buildEncounterFormation(params: BuildFormationParams): EncounterSlotFormation {
  const {
    group,
    encounterOrder,
    gameId,
    dayNumber,
    phaseType,
    totalAliveCount,
    alliances,
    prng,
  } = params;

  const count = group.length;
  const tributeIds = group.map((t) => t.id);
  const npcs = evaluateNPCGeneration(params);

  // Group by formal alliances within the encounter
  const allianceGroups = new Map<string, EngineTribute[]>();
  const unallied: EngineTribute[] = [];

  for (const t of group) {
    const alliance = getTributeAlliance(alliances, t.id);
    if (alliance && alliance.status === "active") {
      const list = allianceGroups.get(alliance.id) ?? [];
      list.push(t);
      allianceGroups.set(alliance.id, list);
    } else {
      unallied.push(t);
    }
  }

  // Someone whose allies are all elsewhere is on their own here.
  const activePactList = Array.from(allianceGroups.values()).filter((members) => members.length > 1);
  unallied.push(...Array.from(allianceGroups.values()).filter((members) => members.length === 1).flat());

  // -------------------------------------------------------------
  // 1. SOLO FORMATIONS (1 Tribute)
  // -------------------------------------------------------------
  if (count === 1) {
    const tribute = group[0];
    const hasNpc = npcs.length > 0;

    // Procedural Philosophy: Critically injured tributes with very low survival
    // have a much higher chance to suffer an environmental mishap / hazard event
    const isVeryLowSurvival = tribute.biometrics.survival <= 25;
    const isCriticalSurvival = tribute.biometrics.survival <= 10;

    const formationType: EncounterType = hasNpc
      ? "solo_pve"
      : (prng.pickWeighted(
          ["solo_forage", "solo_rest", "solo_mishap"],
          isCriticalSurvival
            ? [20, 15, 65]
            : isVeryLowSurvival
            ? [35, 25, 40]
            : [50, 35, 15]
        ) as EncounterType);

    const category: EventCategory = hasNpc
      ? (npcs[0].type === "mutt" ? "mutt" : "hazard")
      : formationType === "solo_mishap"
      ? "hazard"
      : formationType === "solo_forage"
      ? "forage"
      : "social";

    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType,
      category,
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-${tribute.id.slice(0, 8)}`,
          name: tribute.name,
          tributeIds: [tribute.id],
        },
      ],
      thematicContext: {
        locationDescription: hasNpc
          ? `Ambushed by ${npcs[0].name} in the wilderness.`
          : `Navigating the arena grounds in isolation.`,
      },
    };
  }

  // -------------------------------------------------------------
  // 2. DUO FORMATIONS (2 Tributes)
  // -------------------------------------------------------------
  if (count === 2) {
    const [t1, t2] = group;
    const areFormalAllies = activePactList.length === 1 && activePactList[0].length === 2;
    const hasNpc = npcs.length > 0;

    if (areFormalAllies) {
      if (hasNpc) {
        return {
          id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
          encounterOrder,
          formationType: "coop_pve_2",
          category: npcs[0].type === "mutt" ? "mutt" : "hazard",
          tributeIds,
          npcs,
          factions: [
            {
              id: `faction-allied-${t1.id.slice(0, 4)}-${t2.id.slice(0, 4)}`,
              name: `Allied Duo (${t1.name} & ${t2.name})`,
              tributeIds: [t1.id, t2.id],
            },
          ],
          thematicContext: {
            locationDescription: `Cooperating against ${npcs[0].name}.`,
          },
        };
      }

      return {
        id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
        encounterOrder,
        formationType: "allied_camp_2",
        category: "social",
        tributeIds,
        npcs: [],
        factions: [
          {
            id: `faction-allied-${t1.id.slice(0, 4)}-${t2.id.slice(0, 4)}`,
            name: `Allied Camp (${t1.name} & ${t2.name})`,
            tributeIds: [t1.id, t2.id],
          },
        ],
        thematicContext: {
          locationDescription: "Sharing campfire warmth and strategic supplies.",
        },
      };
    }

    // Unallied duo
    const affinity = calculateTributeAffinity(t1, t2);
    const isSameDistrict = t1.district === t2.district;

    // Check for peaceful encounter / truce
    const truceChance = isSameDistrict ? SAME_DISTRICT_TRUCE_PROBABILITY : CROSS_DISTRICT_TRUCE_PROBABILITY;
    if (
      affinity >= SPONTANEOUS_TRUCE_AFFINITY_THRESHOLD &&
      prng.nextBoolean(totalAliveCount <= FINALE_TRIBUTE_COUNT ? truceChance * FINALE_TRUCE_FACTOR : truceChance)
    ) {
      return {
        id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
        encounterOrder,
        formationType: "peaceful_encounter_2",
        category: "social",
        tributeIds,
        npcs,
        factions: [
          {
            id: `faction-${t1.id.slice(0, 6)}`,
            name: t1.name,
            tributeIds: [t1.id],
          },
          {
            id: `faction-${t2.id.slice(0, 6)}`,
            name: t2.name,
            tributeIds: [t2.id],
          },
        ],
        thematicContext: {
          locationDescription: `Tense peaceful encounter between District ${t1.district} and District ${t2.district}.`,
        },
      };
    }

    const formationType: EncounterType = prng.nextBoolean(0.7) ? "duel_1v1" : "standoff_1v1";
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType,
      category: "combat",
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-${t1.id.slice(0, 6)}`,
          name: t1.name,
          tributeIds: [t1.id],
        },
        {
          id: `faction-${t2.id.slice(0, 6)}`,
          name: t2.name,
          tributeIds: [t2.id],
        },
      ],
      thematicContext: {
        locationDescription: `Hostile confrontation in the arena.`,
      },
    };
  }

  // -------------------------------------------------------------
  // 3. TRIO FORMATIONS (3 Tributes)
  // -------------------------------------------------------------
  if (count === 3) {
    const hasNpc = npcs.length > 0;

    // Case 3A: Formal 3-person allied pack
    if (activePactList.length === 1 && activePactList[0].length === 3) {
      const formationType: EncounterType = hasNpc ? "coop_pve_3" : "allied_camp_3";
      return {
        id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
        encounterOrder,
        formationType,
        category: hasNpc ? (npcs[0].type === "mutt" ? "mutt" : "hazard") : "social",
        tributeIds,
        npcs,
        factions: [
          {
            id: `faction-pack-${tributeIds[0].slice(0, 6)}`,
            name: `Allied Pack`,
            tributeIds,
          },
        ],
      };
    }

    // Case 3B: Formal 2-person allied pack vs 1 solo
    if (activePactList.length === 1 && activePactList[0].length === 2) {
      const pack = activePactList[0];
      const solo = unallied[0];
      return {
        id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
        encounterOrder,
        formationType: "ambush_1v2",
        category: "combat",
        tributeIds,
        npcs,
        factions: [
          {
            id: `faction-pack-${pack[0].id.slice(0, 4)}`,
            name: `Hunting Pack (${pack[0].name} & ${pack[1].name})`,
            tributeIds: [pack[0].id, pack[1].id],
          },
          {
            id: `faction-solo-${solo.id.slice(0, 6)}`,
            name: solo.name,
            tributeIds: [solo.id],
          },
        ],
        thematicContext: {
          locationDescription: `Asymmetric pack ambush against ${solo.name}.`,
        },
      };
    }

    // Case 3C: 3 Unallied Tributes -> Evaluate Spontaneous Truce vs 1v1v1 FFA
    const [t1, t2, t3] = group;
    const aff12 = calculateTributeAffinity(t1, t2);
    const aff13 = calculateTributeAffinity(t1, t3);
    const aff23 = calculateTributeAffinity(t2, t3);

    // If two unallied tributes share high affinity (e.g. same district), roll for spontaneous gang-up
    if (aff12 >= SPONTANEOUS_TRUCE_AFFINITY_THRESHOLD && aff12 > aff13 && aff12 > aff23 && prng.nextBoolean(0.75)) {
      return {
        id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
        encounterOrder,
        formationType: "spontaneous_truce_1v2",
        category: "combat",
        tributeIds,
        npcs,
        factions: [
          {
            id: `faction-truce-${t1.id.slice(0, 4)}-${t2.id.slice(0, 4)}`,
            name: `Temporary Truce (${t1.name} & ${t2.name})`,
            tributeIds: [t1.id, t2.id],
            isSpontaneousTruce: true,
          },
          {
            id: `faction-target-${t3.id.slice(0, 6)}`,
            name: t3.name,
            tributeIds: [t3.id],
          },
        ],
        thematicContext: {
          locationDescription: `${t1.name} and ${t2.name} temporarily gang up on ${t3.name}.`,
        },
      };
    }

    // Default 3-Way FFA
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: "ffa_3way",
      category: "combat",
      tributeIds,
      npcs,
      factions: [
        { id: `f-${t1.id.slice(0, 6)}`, name: t1.name, tributeIds: [t1.id] },
        { id: `f-${t2.id.slice(0, 6)}`, name: t2.name, tributeIds: [t2.id] },
        { id: `f-${t3.id.slice(0, 6)}`, name: t3.name, tributeIds: [t3.id] },
      ],
      thematicContext: {
        locationDescription: "Three-way chaotic skirmish in the open arena.",
      },
    };
  }

  // -------------------------------------------------------------
  // 4. QUAD FORMATIONS (4 Tributes)
  // -------------------------------------------------------------
  const [t1, t2, t3, t4] = group;
  const hasNpc = npcs.length > 0;

  // Case 4: Formal 4-person allied pack
  if (activePactList.length === 1 && activePactList[0].length === 4) {
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: hasNpc ? "squad_pve_4way" : "allied_camp_4",
      category: hasNpc ? (npcs[0].type === "mutt" ? "mutt" : "hazard") : "social",
      tributeIds,
      npcs,
      factions: [{ id: `faction-pack-${t1.id.slice(0, 6)}`, name: "Allied Pack", tributeIds }],
    };
  }

  // Case 4A: 2 Allied Duos -> 2v2 Squad War
  if (activePactList.length === 2 && activePactList[0].length === 2 && activePactList[1].length === 2) {
    const duoA = activePactList[0];
    const duoB = activePactList[1];
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: "squad_war_2v2",
      category: "combat",
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-duo-a`,
          name: `Squad A (${duoA[0].name} & ${duoA[1].name})`,
          tributeIds: [duoA[0].id, duoA[1].id],
        },
        {
          id: `faction-duo-b`,
          name: `Squad B (${duoB[0].name} & ${duoB[1].name})`,
          tributeIds: [duoB[0].id, duoB[1].id],
        },
      ],
      thematicContext: {
        locationDescription: "Two distinct alliances clash in a 2v2 squad war.",
      },
    };
  }

  // Case 4B: 1 Allied Trio + 1 Solo -> 1v3 Desperate Stand
  if (activePactList.length === 1 && activePactList[0].length === 3) {
    const pack = activePactList[0];
    const solo = unallied[0];
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: "stand_1v3",
      category: "combat",
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-trio-pack`,
          name: `3-Tribute Hunting Pack`,
          tributeIds: pack.map((p) => p.id),
        },
        {
          id: `faction-solo-${solo.id.slice(0, 6)}`,
          name: solo.name,
          tributeIds: [solo.id],
        },
      ],
      thematicContext: {
        locationDescription: `${solo.name} makes a desperate stand against a 3-person hunting pack.`,
      },
    };
  }

  // Case 4C: 1 Allied Duo + 2 Unallied -> 2v1v1 Asymmetric FFA or 2v2 Truce
  if (activePactList.length === 1 && activePactList[0].length === 2) {
    const duo = activePactList[0];
    const [u1, u2] = unallied;
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: "asymmetric_2v1v1",
      category: "combat",
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-duo`,
          name: `Allied Duo (${duo[0].name} & ${duo[1].name})`,
          tributeIds: [duo[0].id, duo[1].id],
        },
        {
          id: `faction-${u1.id.slice(0, 6)}`,
          name: u1.name,
          tributeIds: [u1.id],
        },
        {
          id: `faction-${u2.id.slice(0, 6)}`,
          name: u2.name,
          tributeIds: [u2.id],
        },
      ],
      thematicContext: {
        locationDescription: `Allied duo ambushes two scattered solo tributes.`,
      },
    };
  }

  // Case 4D: 4 Unallied Tributes -> 4-Way FFA (or Squad PvE if mutt climax)
  if (hasNpc && totalAliveCount <= CLIMAX_MUTTATION_TRIGGER_COUNT) {
    return {
      id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
      encounterOrder,
      formationType: "squad_pve_4way",
      category: "mutt",
      tributeIds,
      npcs,
      factions: [
        {
          id: `faction-climax-survivors`,
          name: `Surviving Tributes Truce`,
          tributeIds,
        },
      ],
      thematicContext: {
        locationDescription: `Final showdown against Gamemaker Mutts.`,
      },
    };
  }

  return {
    id: `enc-${gameId.slice(0, 6)}-d${dayNumber}-${encounterOrder}`,
    encounterOrder,
    formationType: phaseType === "bloodbath" ? "bloodbath_horn_clash" : "ffa_4way",
    category: "combat",
    tributeIds,
    npcs,
    factions: [
      { id: `f-${t1.id.slice(0, 6)}`, name: t1.name, tributeIds: [t1.id] },
      { id: `f-${t2.id.slice(0, 6)}`, name: t2.name, tributeIds: [t2.id] },
      { id: `f-${t3.id.slice(0, 6)}`, name: t3.name, tributeIds: [t3.id] },
      { id: `f-${t4.id.slice(0, 6)}`, name: t4.name, tributeIds: [t4.id] },
    ],
    thematicContext: {
      locationDescription: phaseType === "bloodbath"
        ? "Violent four-way scramble around the Cornucopia horn."
        : "Four-way chaotic free-for-all clash.",
    },
  };
}

// ==========================================
// Helper: NPC Generation Evaluation
// ==========================================

function evaluateNPCGeneration(params: BuildFormationParams): NPCCombatant[] {
  const { totalAliveCount, settings, prng, arenaName, arenaDescription } = params;

  if (!settings.enableMuttations && !settings.enableDisasters) {
    return [];
  }

  // The last two should settle it between themselves.
  if (totalAliveCount <= FINALE_TRIBUTE_COUNT && !prng.nextBoolean(FINALE_NPC_CHANCE)) return [];

  const npcs: NPCCombatant[] = [];

  // 1. Climax Muttation Check (<= 3 alive tributes and climax_only setting)
  if (
    settings.enableMuttations &&
    settings.muttationTiming === "climax_only" &&
    totalAliveCount <= CLIMAX_MUTTATION_TRIGGER_COUNT &&
    prng.nextBoolean(CLIMAX_MUTTATION_CHANCE)
  ) {
    const mutt = pickArenaNpc({ settings, arenaName, arenaDescription, prng });
    npcs.push({
      id: `npc-climax-${prng.nextInt(100, 999)}`,
      name: `Alpha ${mutt.name}`,
      type: "mutt",
      threatLevel: "lethal",
      description: mutt.description,
    });
    return npcs;
  }

  // 2. Any other mutt
  if (settings.enableMuttations) {
    if (prng.nextBoolean(DAY_MUTTATION_CHANCE[settings.muttationTiming])) {
      const mutt = pickArenaNpc({ settings, arenaName, arenaDescription, prng });
      npcs.push({
        id: `npc-mutt-${prng.nextInt(100, 999)}`,
        name: mutt.name,
        type: "mutt",
        threatLevel: "moderate",
        description: mutt.description,
      });
    }
  }

  // 3. Disaster / Environmental Hazard Check
  if (settings.enableDisasters && npcs.length < MAX_NPC_SLOTS_PER_EVENT) {
    const baseDisasterChance =
      settings.disasterFrequency === "frequent"
        ? 0.35
        : settings.disasterFrequency === "moderate"
        ? 0.15
        : 0.05;

    // Procedural Philosophy: Low survival tributes are significantly more vulnerable to arena hazards
    const lowestSurvival = Math.min(...params.group.map((t) => t.biometrics.survival));
    const vulnerabilityMultiplier =
      lowestSurvival <= 10
        ? 4.5
        : lowestSurvival <= 25
        ? 3.0
        : lowestSurvival <= 40
        ? 1.8
        : 1.0;

    const disasterChance = Math.min(0.85, baseDisasterChance * vulnerabilityMultiplier);

    if (prng.nextBoolean(disasterChance)) {
      const hazard = pickArenaHazard({ arenaName, arenaDescription, prng });
      npcs.push({
        id: `npc-hazard-${prng.nextInt(100, 999)}`,
        type: "hazard",
        ...hazard,
      });
    }
  }

  return npcs.slice(0, MAX_NPC_SLOTS_PER_EVENT);
}
