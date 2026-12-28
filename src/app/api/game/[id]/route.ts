/** GET /api/game/[id]: one saved game with its tributes, alliances, phases and events. */

import { NextRequest, NextResponse } from "next/server";
import { apiError, authorizeRequest } from "@/lib/api/request";
import { logError } from "@/lib/log-error";
import { gameIdSchema } from "@/lib/schemas/game";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, context: RouteContext) {
  const auth = await authorizeRequest(req);
  if (!auth.ok) return auth.response;
  const { supabase } = auth;

  const { id: gameId } = await context.params;
  if (!gameIdSchema.safeParse(gameId).success) return apiError("invalid_request");

  // Row Level Security limits this read to the user's own games. A game in the trash counts as missing.
  const { data: game, error: gameError } = await supabase
    .from("games")
    .select("*")
    .eq("id", gameId)
    .is("deleted_at", null)
    .maybeSingle();

  if (gameError) {
    logError("[api/game/[id]] Failed to load game", gameError, { gameId });
    return apiError("unexpected");
  }
  if (!game) return apiError("not_found");

  const [tributesRes, alliancesRes, phasesRes] = await Promise.all([
    supabase
      .from("tributes")
      .select("*")
      .eq("game_id", gameId)
      .order("district", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("game_alliances")
      .select("*")
      .eq("game_id", gameId),
    supabase
      .from("game_phases")
      .select(
        `
        id,
        game_id,
        day_number,
        phase_type,
        phase_order,
        fallen_tribute_ids,
        status,
        created_at,
        game_phase_events (
          id,
          event_order,
          event_category,
          outcome_type,
          tribute_ids,
          killer_ids,
          victim_ids,
          narrative_text,
          requested_at,
          state_delta,
          thematic_context,
          created_at
        )
      `
      )
      .eq("game_id", gameId)
      .order("phase_order", { ascending: true }),
  ]);

  // An incomplete game would look like a different one, so show an error instead.
  const loadError = tributesRes.error ?? alliancesRes.error ?? phasesRes.error;
  if (loadError) {
    logError("[api/game/[id]] Failed to load game details", loadError, { gameId });
    return apiError("unexpected");
  }

  return NextResponse.json({
    success: true,
    game,
    tributes: tributesRes.data,
    alliances: alliancesRes.data,
    phases: phasesRes.data,
  });
}
