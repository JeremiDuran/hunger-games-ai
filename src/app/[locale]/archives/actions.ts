"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import { curateGames, deleteTrashedGames } from "@/lib/dal/archives";
import { getCurrentUser } from "@/lib/dal/session";
import { logError } from "@/lib/log-error";
import {
  deleteGamesSchema,
  moveGamesSchema,
  renameGameSchema,
  setFavoriteSchema,
  type DeleteGamesInput,
  type GameMove,
  type MoveGamesInput,
  type RenameGameInput,
  type SetFavoriteInput,
} from "@/lib/schemas/archives";

export type ArchiveActionResult =
  | { ok: true; count: number }
  | { ok: false; error: "invalid" | "unauthorized" | "notFound" | "failed" };

type Curation = Parameters<typeof curateGames>[2];

/** Shared path of every action: validate, check the user, save, then re-render the list. */
async function runAction<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  save: (userId: string, data: z.output<Schema>) => Promise<number>
): Promise<ArchiveActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const user = await getCurrentUser();
  if (!user || user.isAnonymous) return { ok: false, error: "unauthorized" };

  try {
    const count = await save(user.id, parsed.data);
    // Also refresh when nothing matched: the list on screen is out of date.
    refresh();
    return count > 0 ? { ok: true, count } : { ok: false, error: "notFound" };
  } catch (error) {
    logError("[archives] Could not save the change", error, { userId: user.id });
    return { ok: false, error: "failed" };
  }
}

export async function renameGame(input: RenameGameInput): Promise<ArchiveActionResult> {
  return runAction(renameGameSchema, input, (userId, { gameId, title }) => curateGames(userId, [gameId], { title }));
}

export async function setFavorite(input: SetFavoriteInput): Promise<ArchiveActionResult> {
  return runAction(setFavoriteSchema, input, (userId, { gameId, isFavorite }) =>
    curateGames(userId, [gameId], { is_favorite: isFavorite })
  );
}

function moveChanges(move: GameMove): Curation {
  switch (move) {
    case "archive":
      return { archived_at: new Date().toISOString() };
    case "unarchive":
      return { archived_at: null };
    case "trash":
      return { deleted_at: new Date().toISOString() };
    case "restore":
      return { deleted_at: null };
  }
}

export async function moveGames(input: MoveGamesInput): Promise<ArchiveActionResult> {
  return runAction(moveGamesSchema, input, (userId, { gameIds, move }) =>
    curateGames(userId, gameIds, moveChanges(move))
  );
}

export async function deleteGames(input: DeleteGamesInput): Promise<ArchiveActionResult> {
  return runAction(deleteGamesSchema, input, (userId, { gameIds }) => deleteTrashedGames(userId, gameIds));
}
