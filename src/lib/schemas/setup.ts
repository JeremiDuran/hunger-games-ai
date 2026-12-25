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
  TributeData,
  TributeGender,
  TributesSetupState,
} from "@/types/setup";
import { DEFAULT_NARRATOR, NARRATOR_IDS } from "@/config/narrators";
import { MAX_TOTAL_TRIBUTES, MIN_TOTAL_TRIBUTES } from "@/config/tribute-presets";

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
  avatarUrlInvalid: true,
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

/**
 * Control characters, unpaired surrogates (Postgres rejects them) and invisible characters, except the joiner that
 * many emoji contain. All this text goes into the AI prompt, where a hidden text could pass for a new instruction.
 */
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cs}]|(?!\u200D)\p{Cf}/u;

/** Text on one line: every run of whitespace, line breaks included, becomes one space. */
const lineSchema = () =>
  z
    .string()
    .overwrite((text) => text.replace(/\s+/g, " ").trim())
    .refine((text) => !HIDDEN_CHARACTERS.test(text), msg("invalidValue"));

/** Text that may have line breaks. */
const paragraphSchema = () =>
  z
    .string()
    .overwrite((text) => text.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/\t/g, " ").trim())
    .refine((text) => !HIDDEN_CHARACTERS.test(text.replaceAll("\n", "")), msg("invalidValue"));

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
  narrator: DEFAULT_NARRATOR,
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
        name: lineSchema().min(1).max(60),
        description: lineSchema().max(280),
      })
    )
    .max(10)
    .default([]),
  narrativeVoice: z
    .enum(["novel_cinematic", "capitol_broadcast", "gamemaker_log"] as const satisfies readonly [NarrativeVoice, ...NarrativeVoice[]])
    .default("novel_cinematic"),
  narrator: z.enum(NARRATOR_IDS).default(DEFAULT_NARRATOR),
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

export const SIMULATION_TITLE_LENGTH = { min: 3, max: 80 };

/**
 * Validation schema for the Arena & Environment Protocol (Step 1 of Setup)
 * Follows strict database length and non-empty string constraints with i18n message keys.
 */
export const arenaSetupSchema = z.object({
  simulationTitle: lineSchema()
    .min(SIMULATION_TITLE_LENGTH.min, msg("titleMin"))
    .max(SIMULATION_TITLE_LENGTH.max, msg("titleMax")),
  arenaName: lineSchema()
    .min(3, msg("arenaNameMin"))
    .max(80, msg("arenaNameMax")),
  arenaDescription: paragraphSchema()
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
 * Converts the setup wizard's arena and rules into `public.games` columns.
 */
export function toGameDbPayload(arenaState: ArenaSetupState, rulesState: RulesSetupState) {
  const validated = arenaSetupSchema.parse(arenaState);
  const validatedRules = rulesSetupSchema.parse(rulesState);

  return {
    title: validated.simulationTitle,
    arena_name: validated.arenaName,
    arena_description: validated.arenaDescription,
    narrator: validatedRules.narrator,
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

/**
 * Validation schema for an individual Tribute.
 * Adheres strictly to the Supabase database schema constraints (VARCHAR(280), ENUMs, District 1..24).
 */
export const tributeSchema = z.object({
  id: z.string().min(1).max(64),
  name: lineSchema()
    .min(2, msg("nameMin"))
    .max(60, msg("nameMax")),
  district: z.number().int().min(1).max(24),
  gender: z.enum(["male", "female", "non_binary", "unspecified"] as const satisfies readonly [
    TributeGender,
    ...TributeGender[]
  ]),
  personality: lineSchema()
    .max(280, msg("personalityMax"))
    .default(""),
  physicalAspect: lineSchema()
    .max(280, msg("physicalMax"))
    .default(""),
  avatarUrl: z
    .url({ protocol: /^https$/, normalize: true, ...msg("avatarUrlInvalid") })
    .max(512, msg("avatarUrlInvalid"))
    .nullable()
    .default(null),
});

export const tributesSetupSchema = z.object({
  totalTributes: z
    .number()
    .int()
    .min(MIN_TOTAL_TRIBUTES, msg("totalTributesMin"))
    .max(MAX_TOTAL_TRIBUTES, msg("totalTributesMax"))
    .refine((val) => val % 2 === 0, msg("totalTributesEven")),
  tributesPerDistrict: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  districtCount: z.number().int().min(1).max(24),
  tributes: z
    .array(tributeSchema)
    .min(MIN_TOTAL_TRIBUTES)
    .max(MAX_TOTAL_TRIBUTES)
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

/** Safe parser for the tributes draft kept in browser storage. */
export function safeParseTributesDraft(raw: unknown): TributesSetupState | null {
  const result = tributesSetupSchema.safeParse(raw);
  return result.success ? result.data : null;
}
