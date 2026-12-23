"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import { curateGames } from "@/lib/dal/archives";
import { getCurrentUser } from "@/lib/dal/session";
import {
  moveGamesSchema,
  renameGameSchema,
  setFavoriteSchema,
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
async function curate<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  plan: (data: z.output<Schema>) => { gameIds: string[]; changes: Curation }
): Promise<ArchiveActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const user = await getCurrentUser();
  if (!user || user.isAnonymous) return { ok: false, error: "unauthorized" };

  const { gameIds, changes } = plan(parsed.data);
  try {
    const count = await curateGames(user.id, gameIds, changes);
    // Also refresh when nothing matched: the list on screen is out of date.
    refresh();
    return count > 0 ? { ok: true, count } : { ok: false, error: "notFound" };
  } catch (error) {
    console.error("[archives] Could not update games", { gameIds }, error);
    return { ok: false, error: "failed" };
  }
}

export async function renameGame(input: RenameGameInput): Promise<ArchiveActionResult> {
  return curate(renameGameSchema, input, ({ gameId, title }) => ({ gameIds: [gameId], changes: { title } }));
}

export async function setFavorite(input: SetFavoriteInput): Promise<ArchiveActionResult> {
  return curate(setFavoriteSchema, input, ({ gameId, isFavorite }) => ({
    gameIds: [gameId],
    changes: { is_favorite: isFavorite },
  }));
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
  return curate(moveGamesSchema, input, ({ gameIds, move }) => ({ gameIds, changes: moveChanges(move) }));
}
