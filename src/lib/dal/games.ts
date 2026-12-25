import "server-only";

import type { Narrator } from "@/config/narrators";
import { savedGameToSetupDraft } from "@/lib/setup/from-saved-game";
import { createClient } from "@/lib/supabase/server";
import type { SetupDraft } from "@/types/setup";
import { getCurrentUser } from "./session";

/** Whether the signed-in user may open this game. A game in the trash stays closed until it is restored. */
export async function canOpenGame(gameId: string): Promise<boolean> {
  if (!(await getCurrentUser())) return false;

  // Row Level Security limits this read to the user's own games.
  const supabase = await createClient();
  const { data } = await supabase
    .from("games")
    .select("id")
    .eq("id", gameId)
    .is("deleted_at", null)
    .maybeSingle()
    .throwOnError();
  return data !== null;
}

/** Chooses who writes the texts that the game does not have yet. False when the user has no such game. */
export async function saveNarrator(userId: string, gameId: string, narrator: Narrator): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("games")
    .update({ narrator })
    .eq("user_id", userId)
    .eq("id", gameId)
    .is("deleted_at", null)
    .select("id")
    .throwOnError();
  return data.length > 0;
}

/** The setup of one of the user's own games, to play it again. Null when there is no such game outside the trash. */
export async function loadGameSetup(gameId: string): Promise<{ title: string; draft: SetupDraft } | null> {
  if (!(await getCurrentUser())) return null;

  const supabase = await createClient();
  const { data: game } = await supabase
    .from("games")
    .select(
      "title, arena_name, arena_description, settings, narrator, tributes!tributes_game_id_fkey(id, name, district, gender, personality, physical_aspect, avatar_url)"
    )
    .eq("id", gameId)
    .is("deleted_at", null)
    .maybeSingle()
    .throwOnError();
  if (!game) return null;

  const draft = savedGameToSetupDraft(game, game.tributes);
  return draft && { title: game.title, draft };
}
