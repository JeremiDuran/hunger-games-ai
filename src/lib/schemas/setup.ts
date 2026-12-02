import { z } from "zod";
import type { Messages } from "next-intl";
import {
  ArenaSetupState,
  GamePacing,
  RulesSetupState,
  TurnGranularity,
  CombatLethality,
  SponsorGenerosity,
  MuttationTiming,
  DisasterFrequency,
  AllianceDynamic,
  NarrativeVoice,
  VictoryCondition,
} from "@/types/setup";

/** i18n key under `setup.validation` in `src/messages/*.json`. */
export type ValidationMessageKey = keyof Messages["setup"]["validation"];

/**
 * Runtime mirror of the `setup.validation` keys. Typed as a full Record so adding or
 * removing a message key without updating this map is a compile error.
 */
const VALIDATION_MESSAGE_KEYS: Record<ValidationMessageKey, true> = {
  titleRequired: true,
  titleMin: true,
  titleMax: true,
  arenaNameRequired: true,
  arenaNameMin: true,
  arenaNameMax: true,
  descRequired: true,
  descMin: true,
  descMax: true,
  nameRequired: true,
  nameMin: true,
  nameMax: true,
  personalityMax: true,
  physicalMax: true,
  totalTributesMin: true,
  totalTributesMax: true,
  totalTributesEven: true,
  tributesCountEven: true,
  stepIncomplete: true,
  invalidValue: true,
};

function isValidationMessageKey(message: string): message is ValidationMessageKey {
  return Object.hasOwn(VALIDATION_MESSAGE_KEYS, message);
}

/** Maps a Zod issue message to a translatable key; Zod's built-in English messages become `invalidValue`. */
function toValidationMessageKey(message: string): ValidationMessageKey {
  return isValidationMessageKey(message) ? message : "invalidValue";
}

/** Zod issue option carrying a typed i18n key. */
const msg = (key: ValidationMessageKey) => ({ message: key });

export const DEFAULT_RULES_STATE: RulesSetupState = {
  turnGranularity: "event_by_event",
  pacing: "cinematic",
  combatLethality: "balanced",
  sponsorGenerosity: "standard",
  muttationTiming: "climax_only",
  disasterFrequency: "moderate",
  allianceDynamic: "dynamic_pacts",
  enableMidGameFeast: true,
  enableSpecialEvents: true,
  customNpcs: [],
  narrativeVoice: "novel_cinematic",
  victoryCondition: "sole_victor",
};

export const rulesSetupSchema = z.object({
  turnGranularity: z
    .enum(["event_by_event", "full_phase", "autoplay"] as const satisfies readonly [TurnGranularity, ...TurnGranularity[]])
    .default("event_by_event"),
  pacing: z
    .enum(["instant", "normal", "cinematic"] as const satisfies readonly [GamePacing, ...GamePacing[]])
    .default("cinematic"),
  combatLethality: z
    .enum(["balanced", "high_bloodbath", "gritty_survival"] as const satisfies readonly [CombatLethality, ...CombatLethality[]])
    .default("balanced"),
  sponsorGenerosity: z
    .enum(["standard", "abundance", "famine"] as const satisfies readonly [SponsorGenerosity, ...SponsorGenerosity[]])
    .default("standard"),
  muttationTiming: z
    .enum(["climax_only", "night_stalkers"] as const satisfies readonly [MuttationTiming, ...MuttationTiming[]])
    .default("climax_only"),
  disasterFrequency: z
    .enum(["moderate", "frequent", "reactive_only"] as const satisfies readonly [DisasterFrequency, ...DisasterFrequency[]])
    .default("moderate"),
  allianceDynamic: z
    .enum(["dynamic_pacts", "lone_wolves", "career_pack"] as const satisfies readonly [AllianceDynamic, ...AllianceDynamic[]])
    .default("dynamic_pacts"),
  enableMidGameFeast: z.boolean().default(true),
  enableSpecialEvents: z.boolean().default(true),
  customNpcs: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
      })
    )
    .default([]),
  narrativeVoice: z
    .enum(["novel_cinematic", "capitol_broadcast", "gamemaker_log"] as const satisfies readonly [NarrativeVoice, ...NarrativeVoice[]])
    .default("novel_cinematic"),
  victoryCondition: z
    .enum(["sole_victor", "district_duo_twist", "no_victors"] as const satisfies readonly [VictoryCondition, ...VictoryCondition[]])
    .default("sole_victor"),
});

export type RulesSetupSchemaType = z.infer<typeof rulesSetupSchema>;

/**
 * Safe parser for sessionStorage rules draft.
 */
export function safeParseRulesDraft(raw: unknown): RulesSetupState | null {
  if (!raw || typeof raw !== "object") return null;
  const result = rulesSetupSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/**
 * Validation schema for the Arena & Environment Protocol (Step 1 of Setup)
 * Follows strict database length and non-empty string constraints with i18n message keys.
 */
export const arenaSetupSchema = z.object({
  simulationTitle: z
    .string()
    .trim()
    .min(3, msg("titleMin"))
    .max(80, msg("titleMax")),
  arenaName: z
    .string()
    .trim()
    .min(3, msg("arenaNameMin"))
    .max(80, msg("arenaNameMax")),
  arenaDescription: z
    .string()
    .trim()
    .min(10, msg("descMin"))
    .max(1200, msg("descMax")),
  hazards: z.object({
    enableBloodbath: z.boolean(),
    enableMuttations: z.boolean(),
    enableDisasters: z.boolean(),
    enableSponsorDrops: z.boolean(),
  }),
  pacing: z
    .enum(["instant", "normal", "cinematic"] as const satisfies readonly [GamePacing, ...GamePacing[]])
    .default("cinematic"),
});

export type ArenaSetupSchemaType = z.infer<typeof arenaSetupSchema>;

export type ArenaFieldErrorMap = Partial<{
  simulationTitle: ValidationMessageKey;
  arenaName: ValidationMessageKey;
  arenaDescription: ValidationMessageKey;
  hazards: ValidationMessageKey;
  pacing: ValidationMessageKey;
}>;

/**
 * Validates arena setup state and returns formatted field-level error messages.
 */
export function validateArenaFields(state: ArenaSetupState): {
  isValid: boolean;
  errors: ArenaFieldErrorMap;
} {
  const result = arenaSetupSchema.safeParse(state);

  if (result.success) {
    return { isValid: true, errors: {} };
  }

  const errors: ArenaFieldErrorMap = {};
  for (const issue of result.error.issues) {
    const fieldKey = issue.path[0] as keyof ArenaSetupState;
    if (fieldKey && !errors[fieldKey]) {
      errors[fieldKey] = toValidationMessageKey(issue.message);
    }
  }

  return { isValid: false, errors };
}

/**
 * Converts camelCase React Arena State into snake_case Supabase `public.games` table insert payload.
 * Provides 100% database schema parity with NOT NULL, JSONB settings, and column constraints.
 */
export function toGameDbPayload(
  arenaState: ArenaSetupState,
  userId: string,
  tributeCount: number = 24,
  rulesState?: RulesSetupState
) {
  const validated = arenaSetupSchema.parse(arenaState);
  const validatedRules = rulesSetupSchema.parse(rulesState ?? DEFAULT_RULES_STATE);
  const validatedTributeCount = z
    .number()
    .int()
    .min(2)
    .max(48)
    .refine((val) => val % 2 === 0, { message: "tribute_count must be a multiple of two" })
    .parse(tributeCount);

  return {
    user_id: userId,
    title: validated.simulationTitle,
    arena_name: validated.arenaName,
    arena_description: validated.arenaDescription,
    settings: {
      enable_bloodbath: validated.hazards.enableBloodbath,
      enable_muttations: validated.hazards.enableMuttations,
      enable_disasters: validated.hazards.enableDisasters,
      enable_sponsor_drops: validated.hazards.enableSponsorDrops,
      pacing: validatedRules.pacing,
      turn_granularity: validatedRules.turnGranularity,
      combat_lethality: validatedRules.combatLethality,
      sponsor_generosity: validated.hazards.enableSponsorDrops ? validatedRules.sponsorGenerosity : "disabled",
      muttation_timing: validated.hazards.enableMuttations ? validatedRules.muttationTiming : "disabled",
      disaster_frequency: validated.hazards.enableDisasters ? validatedRules.disasterFrequency : "disabled",
      alliance_dynamic: validatedRules.allianceDynamic,
      enable_mid_game_feast: validatedRules.enableMidGameFeast,
      enable_special_events: validatedRules.enableSpecialEvents,
      custom_npcs: validatedRules.customNpcs ?? [],
      narrative_voice: validatedRules.narrativeVoice,
      victory_condition: validatedRules.victoryCondition,
    },
    tribute_count: validatedTributeCount,
    status: "setup" as const,
  };
}

/**
 * Safe parser for sessionStorage drafts to prevent runtime hydration exceptions from corrupt storage.
 */
export function safeParseArenaDraft(raw: unknown): ArenaSetupState | null {
  if (!raw || typeof raw !== "object") return null;
  const result = arenaSetupSchema.safeParse(raw);
  return result.success ? result.data : null;
}

import { TributeData, TributeGender, TributesSetupState } from "@/types/setup";

/**
 * Validation schema for an individual Tribute.
 * Adheres strictly to the Supabase database schema constraints (VARCHAR(280), ENUMs, District 1..24).
 */
export const tributeSchema = z.object({
  id: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(2, msg("nameMin"))
    .max(60, msg("nameMax")),
  district: z.number().int().min(1).max(24),
  gender: z.enum(["male", "female", "non_binary", "unspecified"] as const satisfies readonly [
    TributeGender,
    ...TributeGender[]
  ]),
  personality: z
    .string()
    .trim()
    .max(280, msg("personalityMax"))
    .default(""),
  physicalAspect: z
    .string()
    .trim()
    .max(280, msg("physicalMax"))
    .default(""),
  avatarUrl: z.string().nullable().default(null),
});

export const tributesSetupSchema = z.object({
  totalTributes: z
    .number()
    .int()
    .min(12, msg("totalTributesMin"))
    .max(48, msg("totalTributesMax"))
    .refine((val) => val % 2 === 0, msg("totalTributesEven")),
  tributesPerDistrict: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  districtCount: z.number().int().min(1).max(24),
  tributes: z
    .array(tributeSchema)
    .refine((arr) => arr.length % 2 === 0, msg("tributesCountEven")),
});

export type TributeFieldErrorMap = Record<
  string, // tribute id
  Partial<Record<keyof TributeData, ValidationMessageKey>>
>;

/**
 * Validates an entire roster of tributes and returns field-level error messages per tribute ID.
 */
export function validateTributesFields(
  tributes: TributeData[],
  expectedCount?: number
): {
  isValid: boolean;
  errors: TributeFieldErrorMap;
} {
  const errors: TributeFieldErrorMap = {};
  let isValid = true;

  if (tributes.length % 2 !== 0) {
    isValid = false;
  }

  if (expectedCount !== undefined && (expectedCount % 2 !== 0 || tributes.length !== expectedCount)) {
    isValid = false;
  }

  for (const tribute of tributes) {
    const result = tributeSchema.safeParse(tribute);
    if (!result.success) {
      isValid = false;
      const tributeErrors: Partial<Record<keyof TributeData, ValidationMessageKey>> = {};
      for (const issue of result.error.issues) {
        const fieldKey = issue.path[0] as keyof TributeData;
        if (fieldKey && !tributeErrors[fieldKey]) {
          tributeErrors[fieldKey] = toValidationMessageKey(issue.message);
        }
      }
      errors[tribute.id] = tributeErrors;
    }
  }

  return { isValid, errors };
}

/**
 * Converts React TributeData list into Supabase `public.tributes` table insert payloads.
 */
export function toTributesDbPayload(tributes: TributeData[], gameId: string) {
  return tributes.map((t) => {
    const validated = tributeSchema.parse(t);
    return {
      game_id: gameId,
      name: validated.name,
      district: validated.district,
      gender: validated.gender,
      personality: validated.personality || "",
      physical_aspect: validated.physicalAspect || "",
      avatar_url: validated.avatarUrl || null,
      status: "alive" as const,
      kill_count: 0,
      stats: { health: 100, strength: 50, agility: 50, intelligence: 50 },
      inventory: [],
    };
  });
}

/**
 * Safe parser for sessionStorage / localStorage tributes draft with legacy migration fallback.
 */
export function safeParseTributesDraft(raw: unknown): TributesSetupState | null {
  if (!raw || typeof raw !== "object") return null;

  // Direct schema parse
  const directResult = tributesSetupSchema.safeParse(raw);
  if (directResult.success) {
    return directResult.data;
  }

  // Legacy draft compatibility fallback
  const legacyDraft = raw as Record<string, unknown>;
  if (Array.isArray(legacyDraft.tributes) && legacyDraft.tributes.length >= 12) {
    const validTributes = legacyDraft.tributes
      .map((t) => {
        const parsed = tributeSchema.safeParse(t);
        return parsed.success ? parsed.data : null;
      })
      .filter((t): t is TributeData => t !== null);

    if (validTributes.length >= 12 && validTributes.length <= 48 && validTributes.length % 2 === 0) {
      const perDistrict = (legacyDraft.tributesPerDistrict === 3 || legacyDraft.tributesPerDistrict === 4)
        ? (legacyDraft.tributesPerDistrict as 3 | 4)
        : 2;
      const total = validTributes.length;
      const districtCount = Math.ceil(total / perDistrict);

      return {
        totalTributes: total,
        tributesPerDistrict: perDistrict,
        districtCount,
        tributes: validTributes,
      };
    }
  }

  return null;
}

