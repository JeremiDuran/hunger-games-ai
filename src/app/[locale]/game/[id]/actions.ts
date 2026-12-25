"use server";

import { saveNarrator } from "@/lib/dal/games";
import { getCurrentUser } from "@/lib/dal/session";
import { logError } from "@/lib/log-error";
import { changeNarratorSchema, type ChangeNarratorInput } from "@/lib/schemas/game";

export type ChangeNarratorResult =
  | { ok: true }
  | { ok: false; error: "invalid" | "unauthorized" | "notFound" | "failed" };

/** Chooses the narrator of the texts that a game does not have yet. Works at any time, also while it is running. */
export async function changeNarrator(input: ChangeNarratorInput): Promise<ChangeNarratorResult> {
  const parsed = changeNarratorSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const { gameId, narrator } = parsed.data;
  try {
    return (await saveNarrator(user.id, gameId, narrator)) ? { ok: true } : { ok: false, error: "notFound" };
  } catch (error) {
    logError("[game] Could not change the narrator", error, { userId: user.id, gameId });
    return { ok: false, error: "failed" };
  }
}
