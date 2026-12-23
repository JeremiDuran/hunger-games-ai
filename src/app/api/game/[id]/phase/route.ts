/**
 * Hunger Games AI — Phase Advancement & Simulation API Route Handler
 * POST advances the match by one phase. GET returns the recorded phases.
 */

import { NextRequest, NextResponse } from "next/server";
import { dbGameStateToEngine } from "@/lib/engine/adapters";
import {
  advanceAndSavePhase,
  GameWriteError,
  type GameWriteErrorCode,
} from "@/lib/persistence/game-writes";
import { advancePhaseRequestSchema, gameIdSchema } from "@/lib/schemas/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const WRITE_ERROR_RESPONSES: Record<GameWriteErrorCode, { status: number; error: string }> = {
  not_found: { status: 404, error: "Game not found or access denied" },
  conflict: { status: 409, error: "This phase was already played" },
  unexpected: { status: 500, error: "Failed to save the phase" },
};

/** The body is optional; an empty one means "advance normally". */
async function readAdvanceRequest(req: NextRequest) {
  const text = await req.text();
  if (!text) return advancePhaseRequestSchema.safeParse({});
  try {
    return advancePhaseRequestSchema.safeParse(JSON.parse(text));
  } catch {
    // Not JSON: let the schema produce the validation error.
    return advancePhaseRequestSchema.safeParse(null);
  }
}

/**
 * POST /api/game/[id]/phase
 * Plays one phase and saves it completely or not at all.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { id: gameId } = await context.params;

  if (!gameIdSchema.safeParse(gameId).success) {
    return NextResponse.json({ error: "Invalid or malformed game UUID" }, { status: 400 });
  }

  const body = await readAdvanceRequest(req);
  if (!body.success) {
    return NextResponse.json({ error: "Invalid phase request" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Unauthorized: User must be signed in to advance game state" },
      { status: 401 }
    );
  }

  // Row Level Security limits this read to the user's own games. A game in the trash counts as missing.
  const { data: gameRow, error: gameError } = await supabase
    .from("games")
    .select("*")
    .eq("id", gameId)
    .is("deleted_at", null)
    .single();

  if (gameError || !gameRow) {
    return NextResponse.json({ error: "Game not found or access denied" }, { status: 404 });
  }

  if (gameRow.status === "finished") {
    return NextResponse.json(
      { error: "Game is already finished", status: "finished", winnerId: gameRow.winner_id },
      { status: 400 }
    );
  }

  const [tributesRes, alliancesRes, phasesRes] = await Promise.all([
    supabase.from("tributes").select("*").eq("game_id", gameId),
    supabase.from("game_alliances").select("*").eq("game_id", gameId),
    supabase
      .from("game_phases")
      .select("*")
      .eq("game_id", gameId)
      .order("phase_order", { ascending: false }),
  ]);

  // Playing on with a missing roster, pact or phase would save a wrong result.
  const loadError = tributesRes.error ?? alliancesRes.error ?? phasesRes.error;
  if (loadError || !tributesRes.data || !alliancesRes.data || !phasesRes.data) {
    console.error("[api/game/phase] Failed to load game state", { gameId }, loadError);
    return NextResponse.json({ error: "Failed to load game state" }, { status: 500 });
  }

  try {
    const { phaseResult, nextGameState } = await advanceAndSavePhase(createAdminClient(), {
      userId: user.id,
      gameState: dbGameStateToEngine({
        gameRow,
        tributeRows: tributesRes.data,
        allianceRows: alliancesRes.data,
        latestPhaseRow: phasesRes.data[0] ?? null,
        hasFeastOccurred: phasesRes.data.some((phase) => phase.phase_type === "feast"),
      }),
      customPhaseType: body.data.customPhaseType,
    });

    const tributes = Array.from(nextGameState.tributes.values());
    const aliveCount = tributes.filter((tribute) => tribute.status === "alive").length;

    return NextResponse.json({
      success: true,
      phase: {
        id: phaseResult.phaseId,
        gameId: phaseResult.gameId,
        dayNumber: phaseResult.dayNumber,
        phaseType: phaseResult.phaseType,
        phaseOrder: phaseResult.phaseOrder,
        fallenTributeIds: phaseResult.fallenTributeIds,
        isVictoryTriggered: phaseResult.isVictoryTriggered,
        winnerIds: phaseResult.winnerIds,
      },
      events: phaseResult.events,
      gameState: {
        currentDay: nextGameState.currentDay,
        currentPhaseType: nextGameState.currentPhaseType,
        phaseOrder: nextGameState.phaseOrder,
        status: nextGameState.status,
        winnerIds: nextGameState.winnerIds,
        aliveCount,
        fallenCount: tributes.length - aliveCount,
      },
    });
  } catch (error) {
    const code = error instanceof GameWriteError ? error.code : "unexpected";
    if (code === "unexpected") {
      console.error("[api/game/phase] Failed to advance game", { gameId }, error);
    }
    const { status, error: message } = WRITE_ERROR_RESPONSES[code];
    return NextResponse.json({ error: message }, { status });
  }
}

/**
 * GET /api/game/[id]/phase
 * Fetches all chronological phases and events for game history replay.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { id: gameId } = await context.params;

    if (!gameIdSchema.safeParse(gameId).success) {
      return NextResponse.json(
        { error: "Invalid or malformed game UUID" },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized: User must be signed in to view game history" },
        { status: 401 }
      );
    }

    const { data: game } = await supabase
      .from("games")
      .select("id")
      .eq("id", gameId)
      .is("deleted_at", null)
      .maybeSingle()
      .throwOnError();

    if (!game) {
      return NextResponse.json({ error: "Game not found or access denied" }, { status: 404 });
    }

    const { data: phases, error: phasesError } = await supabase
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
          state_delta,
          thematic_context,
          created_at
        )
      `
      )
      .eq("game_id", gameId)
      .order("phase_order", { ascending: true });

    if (phasesError) {
      return NextResponse.json(
        { error: "Failed to fetch game phases", details: phasesError },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      gameId,
      phases: phases ?? [],
    });
  } catch (error) {
    console.error("[api/game/phase] GET error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch game history",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
