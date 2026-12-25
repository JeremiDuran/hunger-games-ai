/**
 * Loads what the AI storyteller needs for one saved event.
 * The prompt is always built from database rows, so nobody can send their own prompt.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Narrator } from "@/config/narrators";
import { dbEventToEngine, dbGameSettingsToEngine, dbTributeToEngine } from "@/lib/engine/adapters";
import { serializeEventToNarrativePayload } from "@/lib/engine/narrative-serializer";
import type { NarrativeRequest } from "@/lib/schemas/narrative";
import type { Database } from "@/types/database";

type DbClient = SupabaseClient<Database>;

interface EventRef {
  gameId: string;
  eventId: string;
}

export interface EventNarrative {
  /** Empty until the AI has written the text. */
  savedText: string;
  narrator: Narrator;
  request: NarrativeRequest;
}

/** Returns null when the event does not exist, its game is in the trash, or the client may not see it. */
export async function loadEventNarrative(
  client: DbClient,
  { gameId, eventId }: EventRef
): Promise<EventNarrative | null> {
  const { data: event } = await client
    .from("game_phase_events")
    .select("*, game:games!inner(title, arena_name, arena_description, settings, narrator)")
    .eq("id", eventId)
    .eq("game_id", gameId)
    .is("game.deleted_at", null)
    .maybeSingle()
    .throwOnError();
  if (!event) return null;

  const { data: tributeRows } = await client
    .from("tributes")
    .select("*")
    .eq("game_id", gameId)
    .in("id", event.tribute_ids)
    .throwOnError();

  const { game } = event;
  return {
    savedText: event.narrative_text.trim(),
    narrator: game.narrator,
    request: serializeEventToNarrativePayload(dbEventToEngine(event), {
      simulationTitle: game.title,
      arenaName: game.arena_name,
      arenaDescription: game.arena_description,
      narrativeVoice: dbGameSettingsToEngine(game.settings).narrativeVoice,
      tributes: new Map(tributeRows.map((row) => [row.id, dbTributeToEngine(row)])),
    }),
  };
}
