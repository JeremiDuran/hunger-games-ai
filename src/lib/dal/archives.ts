import "server-only";

import { z } from "zod";
import type { ArchiveCursor, ArchiveSearch } from "@/lib/schemas/archives";
import { createClient } from "@/lib/supabase/server";
import type { Database, Enums, TablesUpdate } from "@/types/database";

const PAGE_SIZE = 20;

const victorsSchema = z.array(z.object({ name: z.string(), district: z.number() }));

export interface ArchivedGame {
  id: string;
  title: string;
  arenaName: string;
  status: Enums<"game_status">;
  tributeCount: number;
  aliveCount: number;
  currentDay: number;
  isFavorite: boolean;
  isArchived: boolean;
  lastPlayedAt: string;
  /** Set while the game is in the trash. */
  deletedAt: string | null;
  /** Two for a shared win, none for a draw or an unfinished game. */
  victors: z.infer<typeof victorsSchema>;
  rematchOf: { id: string; title: string } | null;
}

type ArchiveRow = Database["public"]["Functions"]["list_game_archive"]["Returns"][number];

function toArchivedGame(row: ArchiveRow): ArchivedGame {
  return {
    id: row.id,
    title: row.title,
    arenaName: row.arena_name,
    status: row.status,
    tributeCount: row.tribute_count,
    aliveCount: row.alive_count,
    currentDay: row.current_day,
    isFavorite: row.is_favorite,
    isArchived: Boolean(row.archived_at),
    lastPlayedAt: row.last_played_at,
    deletedAt: row.deleted_at,
    victors: victorsSchema.parse(row.victors),
    // Generated types miss that the rematch columns, deleted_at and archived_at can be null.
    rematchOf: row.rematch_of ? { id: row.rematch_of, title: row.rematch_title } : null,
  };
}

/** One page of the signed-in user's games. Row Level Security keeps other users' games out. */
export async function listArchivedGames({
  view,
  q,
  sort,
  after,
}: ArchiveSearch): Promise<{ games: ArchivedGame[]; nextCursor: ArchiveCursor | null }> {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("list_game_archive", {
      p_view: view,
      p_search: q,
      p_newest_first: sort === "newest",
      p_cursor_played_at: after?.playedAt,
      p_cursor_id: after?.id,
      // One extra row tells whether there is a next page.
      p_limit: PAGE_SIZE + 1,
    })
    .throwOnError();

  const games = data.slice(0, PAGE_SIZE).map(toArchivedGame);
  const last = games.at(-1);
  return {
    games,
    nextCursor: last && data.length > PAGE_SIZE ? { playedAt: last.lastPlayedAt, id: last.id } : null,
  };
}

/** The signed-in user's most recently played unfinished games. */
export async function listUnfinishedGames(limit: number): Promise<ArchivedGame[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("list_game_archive", { p_view: "in_progress", p_limit: limit })
    .throwOnError();
  return data.map(toArchivedGame);
}

type GameCuration = Pick<TablesUpdate<"games">, "title" | "is_favorite" | "archived_at" | "deleted_at">;

/** Changes how the user files their games, never their outcome. Returns how many games were changed. */
export async function curateGames(userId: string, gameIds: string[], changes: GameCuration): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("games")
    .update(changes)
    .eq("user_id", userId)
    .in("id", gameIds)
    .select("id")
    .throwOnError();
  return data.length;
}

/** Deletes games for good, with everything in them. Only games in the trash qualify. Returns how many were deleted. */
export async function deleteTrashedGames(userId: string, gameIds: string[]): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("games")
    .delete()
    .eq("user_id", userId)
    .in("id", gameIds)
    .not("deleted_at", "is", null)
    .select("id")
    .throwOnError();
  return data.length;
}
