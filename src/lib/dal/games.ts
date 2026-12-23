import "server-only";

import { createClient } from "@/lib/supabase/server";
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
