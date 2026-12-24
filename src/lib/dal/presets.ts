import "server-only";

import { z } from "zod";
import { PRESET_KINDS, presetDraftSchemas, type NewPreset, type PresetKind } from "@/lib/schemas/presets";
import { logError } from "@/lib/log-error";
import { createClient } from "@/lib/supabase/server";
import type { SetupDraft } from "@/types/setup";

const presetKindSchema = z.enum(PRESET_KINDS);

export interface PresetSummary {
  id: string;
  kind: PresetKind;
  name: string;
  updatedAt: string;
}

export interface SavedPreset {
  kind: PresetKind;
  name: string;
  draft: Partial<SetupDraft>;
}

export type PresetWriteResult = "saved" | "notFound" | "nameTaken" | "limitReached" | "tooLarge";

/** Database refusals the user can do something about. */
const WRITE_ERRORS: Record<string, PresetWriteResult> = {
  "23505": "nameTaken", // unique index on owner, kind and name
  "23514": "tooLarge", // check on the payload size; names were already validated
  PT409: "limitReached", // raised by prepare_user_preset()
};

function toWriteResult(rows: unknown[] | null, error: { code: string; message: string } | null): PresetWriteResult {
  if (!error) return rows?.length ? "saved" : "notFound";
  const result = WRITE_ERRORS[error.code];
  if (!result) throw new Error("Could not save the preset", { cause: error });
  return result;
}

/** The signed-in user's presets by name, without their content. Row Level Security keeps other users' out. */
export async function listPresets(): Promise<PresetSummary[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("user_presets").select("id, kind, name, updated_at").order("name").throwOnError();
  return data.map((row) => ({
    id: row.id,
    kind: presetKindSchema.parse(row.kind),
    name: row.name,
    updatedAt: row.updated_at,
  }));
}

/** Returns null when the preset does not exist, belongs to someone else or no longer fits the setup wizard. */
export async function loadPreset(presetId: string): Promise<SavedPreset | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_presets")
    .select("kind, name, payload")
    .eq("id", presetId)
    .maybeSingle()
    .throwOnError();
  if (!data) return null;

  const kind = presetKindSchema.parse(data.kind);
  const draft = presetDraftSchemas[kind].safeParse(data.payload);
  if (!draft.success) {
    logError("[presets] Saved preset is no longer valid", draft.error, { presetId });
    return null;
  }
  return { kind, name: data.name, draft: draft.data };
}

export async function createPreset(userId: string, { kind, name, draft }: NewPreset): Promise<PresetWriteResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_presets")
    .insert({ user_id: userId, kind, name, payload: draft })
    .select("id");
  return toWriteResult(data, error);
}

export async function renamePreset(userId: string, presetId: string, name: string): Promise<PresetWriteResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_presets")
    .update({ name })
    .eq("user_id", userId)
    .eq("id", presetId)
    .select("id");
  return toWriteResult(data, error);
}

/** Returns false when there was nothing to delete. */
export async function deletePreset(userId: string, presetId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_presets")
    .delete()
    .eq("user_id", userId)
    .eq("id", presetId)
    .select("id")
    .throwOnError();
  return data.length > 0;
}
