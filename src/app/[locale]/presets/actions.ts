"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import * as presets from "@/lib/dal/presets";
import { getCurrentUser } from "@/lib/dal/session";
import { logError } from "@/lib/log-error";
import { presetIdSchema, renamePresetSchema, savePresetSchema, type SavePresetInput } from "@/lib/schemas/presets";

type Refusal = "invalid" | "unauthorized" | "failed" | Exclude<presets.PresetWriteResult, "saved">;
type PresetFailure = { ok: false; error: Refusal };

export type PresetActionResult = { ok: true } | PresetFailure;
export type LoadPresetResult = { ok: true; preset: presets.SavedPreset } | PresetFailure;

/** Shared path of every action: validate, check the user, then run it. */
async function runAction<Schema extends z.ZodType, Result>(
  schema: Schema,
  input: unknown,
  action: (userId: string, data: z.output<Schema>) => Promise<Result>
): Promise<Result | PresetFailure> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const user = await getCurrentUser();
  if (!user || user.isAnonymous) return { ok: false, error: "unauthorized" };

  try {
    return await action(user.id, parsed.data);
  } catch (error) {
    logError("[presets] Action failed", error);
    return { ok: false, error: "failed" };
  }
}

/** Also refreshes after a refusal: the presets on screen may be out of date. */
function finishWrite(result: presets.PresetWriteResult): PresetActionResult {
  refresh();
  return result === "saved" ? { ok: true } : { ok: false, error: result };
}

export async function savePreset(input: SavePresetInput): Promise<PresetActionResult> {
  return runAction(savePresetSchema, input, async (userId, preset) =>
    finishWrite(await presets.createPreset(userId, preset))
  );
}

export async function renamePreset(input: z.input<typeof renamePresetSchema>): Promise<PresetActionResult> {
  return runAction(renamePresetSchema, input, async (userId, { presetId, name }) =>
    finishWrite(await presets.renamePreset(userId, presetId, name))
  );
}

export async function deletePreset(presetId: string): Promise<PresetActionResult> {
  return runAction(presetIdSchema, presetId, async (userId, id) =>
    finishWrite((await presets.deletePreset(userId, id)) ? "saved" : "notFound")
  );
}

/** Reads one preset for the setup wizard. */
export async function loadPreset(presetId: string): Promise<LoadPresetResult> {
  return runAction(presetIdSchema, presetId, async (_userId, id): Promise<LoadPresetResult> => {
    const preset = await presets.loadPreset(id);
    return preset ? { ok: true, preset } : { ok: false, error: "notFound" };
  });
}
