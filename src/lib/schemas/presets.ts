import { z } from "zod";
import { arenaSetupSchema, rulesSetupSchema, tributesSetupSchema } from "./setup";

export const PRESET_KINDS = ["arena", "roster"] as const;
export type PresetKind = (typeof PRESET_KINDS)[number];

export const PRESET_NAME_LENGTH = { min: 1, max: 60 };

export const presetIdSchema = z.uuid();
export const presetNameSchema = z.string().trim().min(PRESET_NAME_LENGTH.min).max(PRESET_NAME_LENGTH.max);

/** The setup steps each kind of preset fills in. Also checked on loading, because saved data can be outdated. */
export const presetDraftSchemas = {
  arena: z.object({ arena: arenaSetupSchema, rules: rulesSetupSchema }),
  roster: z.object({
    tributes: tributesSetupSchema.refine((roster) => roster.tributes.length === roster.totalTributes),
  }),
};

export const savePresetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("arena"), name: presetNameSchema, draft: presetDraftSchemas.arena }),
  z.object({ kind: z.literal("roster"), name: presetNameSchema, draft: presetDraftSchemas.roster }),
]);

export const renamePresetSchema = z.object({ presetId: presetIdSchema, name: presetNameSchema });

export type SavePresetInput = z.input<typeof savePresetSchema>;
export type NewPreset = z.output<typeof savePresetSchema>;
