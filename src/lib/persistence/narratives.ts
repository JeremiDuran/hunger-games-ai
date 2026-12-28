/**
 * Loads what the AI storyteller needs for one saved event, and records which events the player asked for.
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
  /** An earlier event of the phase was never asked for, so it is not the turn of this one. */
  isTooEarly: boolean;
  narrator: Narrator;
  request: NarrativeRequest;
}

/** Whether the player still has to ask for an event of this phase. With `beforeOrder`, only earlier events count. */
export async function hasUnrequestedEvents(client: DbClient, phaseId: string, beforeOrder?: number): Promise<boolean> {
  let query = client.from("game_phase_events").select("id").eq("phase_id", phaseId).is("requested_at", null);
  if (beforeOrder !== undefined) query = query.lt("event_order", beforeOrder);
  const { data } = await query.limit(1).throwOnError();
  return data.length > 0;
}

/** Players may not write events themselves, so this needs the admin client. Only the first request counts. */
export async function markEventRequested(admin: DbClient, eventId: string): Promise<void> {
  await admin
    .from("game_phase_events")
    .update({ requested_at: new Date().toISOString() })
    .eq("id", eventId)
    .is("requested_at", null)
    .throwOnError();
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

  const [{ data: tributeRows }, isTooEarly] = await Promise.all([
    client.from("tributes").select("*").eq("game_id", gameId).in("id", event.tribute_ids).throwOnError(),
    hasUnrequestedEvents(client, event.phase_id, event.event_order),
  ]);

  const { game } = event;
  return {
    savedText: event.narrative_text.trim(),
    isTooEarly,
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
