/**
 * Hunger Games AI — Simulation Engine Constants & Numerical Thresholds
 * Centralized configuration adhering to no-magic-numbers and domain rules.
 */

// ==========================================
// 1. Biometric Bounds & Defaults
// ==========================================

export const MIN_BIOMETRIC = 0;
export const MAX_BIOMETRIC = 100;
export const BASELINE_BIOMETRIC = 50;

/** Survival minimum is strictly 1 (never 0). Low survival tributes face hazard death events. */
export const MIN_SURVIVAL = 1;
export const MAX_SURVIVAL = 100;
export const MIN_SANITY = 0;
export const MAX_SANITY = 100;

// ==========================================
// 2. Physical Vitality (Survival) Thresholds
// ==========================================

/** Survival 80–100: Unscathed / Peak condition */
export const SURVIVAL_PRIME_THRESHOLD = 80;

/** Survival 55–79: Scratched / Bruised */
export const SURVIVAL_SCRATCHED_THRESHOLD = 55;

/** Survival 30–54: Wounded / Fatigued */
export const SURVIVAL_WOUNDED_THRESHOLD = 30;

/** Survival 1–29: Critically Injured / Bleeding */
export const SURVIVAL_CRITICAL_THRESHOLD = 1;

/** Survival <= 0: Fatal Collapse / Death */
export const SURVIVAL_FATAL_THRESHOLD = 0;

// ==========================================
// 3. Psychological Fortitude (Sanity) Thresholds
// ==========================================

/** Sanity 80–100: Resolute / Calm */
export const SANITY_RESOLUTE_THRESHOLD = 80;

/** Sanity 55–79: Alert / Composed */
export const SANITY_COMPOSED_THRESHOLD = 55;

/** Sanity 35–54: Shaken / Anxious */
export const SANITY_ANXIOUS_THRESHOLD = 35;

/** Sanity 15–34: Paranoid / Disturbed */
export const SANITY_PARANOID_THRESHOLD = 15;

/** Sanity 1–14: Delirious / Manic */
export const SANITY_MANIC_THRESHOLD = 1;

/**
 * Sanity < 25 triggers high risk of Paranoid Betrayal against allies
 * and erratic panic combat gambits.
 */
export const SANITY_BETRAYAL_THRESHOLD = 25;

/**
 * Sanity > 75 enables high tactical patience, stealth ambush execution,
 * and disciplined supply management.
 */
export const SANITY_TACTICAL_THRESHOLD = 75;

// ==========================================
// 4. Slot Architecture & Alliance Bounds
// ==========================================

export const MAX_TRIBUTE_SLOTS_PER_EVENT = 4;
export const MIN_TRIBUTE_SLOTS_PER_EVENT = 1;
export const MAX_NPC_SLOTS_PER_EVENT = 2;

/** Mutts one game remembers, those of its settings included. The database refuses a list larger than 32 KB. */
export const MAX_KNOWN_NPCS = 40;

/** Absolute hard maximum members in a single persistent alliance */
export const MAX_ALLIANCE_SIZE = 5;
/** Minimum members required for an active alliance */
export const MIN_ALLIANCE_SIZE = 2;

/** Small match size threshold (<= 12 tributes) where max alliance is scaled down */
export const SMALL_ROSTER_THRESHOLD = 12;
export const STANDARD_ROSTER_THRESHOLD = 24;

/** Probability of a non-career tribute being recruited into a career pack at startup */
export const CAREER_PACK_NON_CAREER_RECRUIT_CHANCE = 0.15;

/** Pack cohesion metric thresholds (0 to 100) */
export const ALLIANCE_COHESION_HIGH = 75;
export const ALLIANCE_COHESION_STRAINED = 40;
export const ALLIANCE_COHESION_FRACTURE = 25;

/** Tactical ambush power bonus for backstabbing an ally (+35% combat power) */
export const ALLIANCE_AMBUSH_POWER_BONUS = 1.35;

/** Probability of outer district partners forming a starting alliance in dynamic pacts mode */
export const SAME_DISTRICT_ALLIANCE_PROBABILITY = 0.20;

/** Truce probabilities for peaceful day encounters */
export const SAME_DISTRICT_TRUCE_PROBABILITY = 0.8;
export const CROSS_DISTRICT_TRUCE_PROBABILITY = 0.45;

export const ENDGAME_TRIBUTE_COUNT = 4;
export const CLIMAX_MUTTATION_TRIGGER_COUNT = 3;
/** Chance per day event. The rest of the time, the last tributes fight each other. */
export const CLIMAX_MUTTATION_CHANCE = 0.4;
/** Chance per day event that a mutt shows up before the climax. */
export const DAY_MUTTATION_CHANCE = { climax_only: 0.08, night_stalkers: 0.15 } as const;

// ==========================================
// 5. Combat & Equipment Multipliers
// ==========================================

/** Base armed combat advantage bonus (+35% probability shift) */
export const ARMED_COMBAT_ADVANTAGE = 1.35;

/** Multiplier bonus when engaging with numerical superiority (e.g. 2v1) */
export const NUMERICAL_SUPERIORITY_ADVANTAGE = 1.4;

// ==========================================
// 6. Sponsor Generosity Probabilities
// ==========================================

export const SPONSOR_PROBABILITY_FAMINE = 0.015;
export const SPONSOR_PROBABILITY_STANDARD = 0.04;
export const SPONSOR_PROBABILITY_ABUNDANCE = 0.10;

/** Max sponsor gifts that can descend in a single Day phase */
export const MAX_SPONSOR_DROPS_PER_DAY_STANDARD = 1;
export const MAX_SPONSOR_DROPS_PER_DAY_ABUNDANCE = 2;

// ==========================================
// 7. Night Phase Environmental & Camp Parameters
// ==========================================

export const NIGHT_CAMP_SANITY_RECOVERY = 15;
export const NIGHT_LONE_EXPOSURE_SURVIVAL_PENALTY = -12;
export const NIGHT_LONE_ISOLATION_SANITY_PENALTY = -15;

/** How likely each event of the night is, compared with the others that are possible for the same tributes. */
export const NIGHT_ENCOUNTER_WEIGHTS = {
  lone: { exposure: 60, shelter: 15, treatWounds: 30, meal: 15, badDreams: 15, scavenge: 12, lostItem: 8, hazard: 40 },
  pair: { ambush: 80, theft: 25, sharedFire: 15, nearMiss: 12 },
  camp: { watch: 20, talk: 25, alarm: 20, treatWounds: 60, meal: 30 },
} as const;

/** Chance that a lone tribute crosses paths with another one during the night. */
export const NIGHT_PAIR_CHANCE = 0.45;
/** With fewer tributes left, nobody agrees to a truce. */
export const NIGHT_TRUCE_MIN_LIVING = 4;
export const NIGHT_THEFT_SUCCESS_CHANCE = 0.7;
export const NIGHT_HAZARD_DAMAGE = 25;
export const NIGHT_WOUND_TREATMENT_THRESHOLD = 75;
export const NIGHT_CAMP_WOUND_THRESHOLD = 60;
export const NIGHT_HUNGER_THRESHOLD = 90;
export const NIGHT_BAD_DREAMS_SANITY_THRESHOLD = 60;
export const NIGHT_BAD_DREAMS_SANITY_PENALTY = -20;
export const NIGHT_LOST_ITEM_SANITY_PENALTY = -8;
export const NIGHT_NEAR_MISS_SANITY_PENALTY = -5;
export const NIGHT_THEFT_SANITY_PENALTY = -10;
export const NIGHT_SHELTER_SANITY_RECOVERY = 5;
export const NIGHT_SHARED_FIRE_SANITY_RECOVERY = 8;
export const NIGHT_CAMP_ALARM_SANITY_RECOVERY = 5;
export const NIGHT_SHARED_MEAL_SURVIVAL_RECOVERY = 8;

// ==========================================
// 8. Bloodbath & Feast Thresholds
// ==========================================

export const BLOODBATH_CAREER_RUSH_PROBABILITY = 0.9;
export const BLOODBATH_STANDARD_RUSH_PROBABILITY = 0.45;
export const BLOODBATH_SCARED_FLEE_THRESHOLD = 35;

/** Bloodbath Horn Rush lethality boost (representing chaotic opening horn melee) */
export const BLOODBATH_CHAOS_DAMAGE_MULTIPLIER = 1.6;
export const BLOODBATH_CONTESTED_WEAPON_BASE_DAMAGE = 35;
/** Chance that a career tribute who rushes in hunts down someone at the edge instead of fighting at the horn. */
export const BLOODBATH_CAREER_SWEEP_CHANCE = 0.4;

export const FEAST_DESPERATE_SURVIVAL_THRESHOLD = 40;
export const FEAST_DESPERATE_ATTENDANCE_PROBABILITY = 0.85;
export const FEAST_STANDARD_ATTENDANCE_PROBABILITY = 0.5;
export const FEAST_LETHALITY_MULTIPLIER = 1.4;

/** Minimum living combatants required for a Feast (1-2 is final climax duel) */
export const FEAST_MIN_LIVING_TRIBUTES = 3;
/** Earliest arena day a Feast can spawn (Day 0 is Bloodbath, Day 1 is morning scatter) */
export const FEAST_EARLIEST_DAY = 2;
/** Hard cap day: 100% forced Feast spawn if it has not occurred yet */
export const FEAST_HARD_CAP_DAY = 14;
/** Soft cap ratio: 50% casualty threshold providing elevated probability boost */
export const FEAST_HALFWAY_RATIO = 0.5;

// ==========================================
// 9. Night Ambush & Exposure Constants
// ==========================================

export const NIGHT_AMBUSH_POWER_MULTIPLIER = 1.35;
export const NIGHT_AMBUSH_CRITICAL_FATAL_BONUS = 0.35;

/** How many tributes a day event has. Two are the classic, then one alone. Larger groups are there, but not all the time. */
export const DAY_GROUP_SIZES = [1, 2, 3, 4];
export const DAY_GROUP_SIZE_WEIGHTS = [32, 44, 15, 9];
/** Chance for each place in a day event that it goes to an ally of the first tribute, if there is one left. */
export const ALLIES_TOGETHER_CHANCE = 0.6;
/** How often a phase that nobody survives is rolled again before the engine gives up. */
export const MAX_PHASE_REROLLS = 200;
/** Chance that the ones who still stand in a free-for-all go on, once everybody has fought. */
export const FREE_FOR_ALL_CONTINUE_CHANCE = 0.35;
/** Chance that a tribute who is killed in a free-for-all takes their killer along. */
export const FREE_FOR_ALL_MUTUAL_KILL_CHANCE = 0.15;
/** Chance by day that an ally who has a reason to betray the others does it. */
export const DAY_BETRAYAL_CHANCE = 0.65;
export const DAY_ALLIES_SANITY_RECOVERY = 10;

// ==========================================
// 9b. Bystanders of a Fight
// ==========================================

/** How likely each reaction is for someone who is present while two others fight. Partners are on the side of a fighter. */
export const BYSTANDER_REACTION_WEIGHTS = {
  partner: { helps: 50, deserts: 15, stunned: 35 },
  outsider: { watches: 50, escapes: 30, stunned: 20 },
} as const;
/** Combat power of a fighter for each partner who helps. */
export const BYSTANDER_HELP_MULTIPLIER = 1.4;
export const BYSTANDER_LOST_FIGHT_DAMAGE = 12;
export const BYSTANDER_SANITY_CHANGES = { helps: -3, deserts: -10, stunned: -10, watches: -5, escapes: -5 } as const;
/** Below these, partners help less, and shaken ones run away more often. */
export const BYSTANDER_SHAKEN_SANITY = 40;
export const BYSTANDER_WEAK_SURVIVAL = 35;

// ==========================================
// 10. Arena Hazard & Muttation Constants
// ==========================================

export const HAZARD_BASE_AOE_DAMAGE = 35;
export const HAZARD_AGILITY_EVASION_SURVIVAL_THRESHOLD = 60;
export const MUTT_SWARM_POWER_PER_MEMBER = 35;

/** Elevated damage parameters for whole-phase Cataclysms */
export const CATACLYSM_BASE_DAMAGE = 35;
export const CATACLYSM_DAMAGE_MULTIPLIER = 1.25;

// ==========================================
// 11. Combat Lethality Calibration Parameters
// ==========================================

export const LETHALITY_FACTORS = {
  high_bloodbath: {
    damageMultiplier: 1.35,
    criticalFatalProbability: 0.4,
    standoffProbability: 0.1,
  },
  balanced: {
    damageMultiplier: 1.0,
    criticalFatalProbability: 0.2,
    standoffProbability: 0.25,
  },
  gritty_survival: {
    damageMultiplier: 0.8,
    criticalFatalProbability: 0.08,
    standoffProbability: 0.45,
  },
} as const;

/** Fights get deadlier and standoffs rarer when few tributes are left. The first row that fits counts. */
export const ENDGAME_PRESSURE = [
  { maxLiving: 2, fatality: 1.9, standoff: 0.2 },
  { maxLiving: 4, fatality: 1.4, standoff: 0.5 },
  { maxLiving: 8, fatality: 1.15, standoff: 0.8 },
] as const;
/** With this many tributes left, the next death ends the game. */
export const FINALE_TRIBUTE_COUNT = 2;
/** Chance that the last two meet at night. They fight awake, because nobody should win against a sleeper. */
export const FINALE_NIGHT_DUEL_CHANCE = 0.75;
/** Chance that a mutt or hazard may disturb the last two by day. */
export const FINALE_NPC_CHANCE = 0.25;
/** Scales the chance that the last two make peace by day. */
export const FINALE_TRUCE_FACTOR = 0.15;
/** Cataclysms and mutt attacks on the whole arena need more tributes than a finale has. */
export const SPECIAL_EVENT_MIN_LIVING = 3;

/**
 * Phase after which every further phase is a cataclysm. Most games end within 30 phases, but healing can outpace
 * the damage when hazards are off, and such a game would never end.
 */
export const STALEMATE_PHASE_ORDER = 40;
