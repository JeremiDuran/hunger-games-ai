/**
 * Loads what the AI storyteller needs for one saved event, and stores the finished text.
 * The prompt is always built from database rows, so nobody can send their own prompt.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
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
  request: NarrativeRequest;
}

/** Returns null when the event does not exist, its game is in the trash, or the client may not see it. */
export async function loadEventNarrative(
  client: DbClient,
  { gameId, eventId }: EventRef
): Promise<EventNarrative | null> {
  const { data: event } = await client
    .from("game_phase_events")
    .select("*, game:games!inner(title, arena_name, arena_description, settings)")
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
    request: serializeEventToNarrativePayload(dbEventToEngine(event), {
      simulationTitle: game.title,
      arenaName: game.arena_name,
      arenaDescription: game.arena_description,
      narrativeVoice: dbGameSettingsToEngine(game.settings).narrativeVoice,
      tributes: new Map(tributeRows.map((row) => [row.id, dbTributeToEngine(row)])),
    }),
  };
}

/** Saves AI text once: an event that already has a narrative keeps it. Never pass fallback text. */
export async function saveNarrative(
  admin: DbClient,
  { gameId, eventId }: EventRef,
  { text, model }: { text: string; model: string }
): Promise<void> {
  await admin
    .from("game_phase_events")
    .update({ narrative_text: text, narrative_model: model })
    .eq("id", eventId)
    .eq("game_id", gameId)
    .eq("narrative_text", "")
    .throwOnError();
}
