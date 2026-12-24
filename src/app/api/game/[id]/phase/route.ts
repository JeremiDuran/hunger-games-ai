/**
 * POST /api/game/[id]/phase: plays the next phase and saves it completely or not at all.
 * There is no request body: the engine alone decides which phase comes next.
 */

import { NextRequest, NextResponse } from "next/server";
import { apiError, authorizeRequest } from "@/lib/api/request";
import { dbGameStateToEngine } from "@/lib/engine/adapters";
import { logError } from "@/lib/log-error";
import { advanceAndSavePhase, GameWriteError } from "@/lib/persistence/game-writes";
import { gameIdSchema } from "@/lib/schemas/game";
import { createAdminClient } from "@/lib/supabase/admin";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await authorizeRequest(req);
  if (!auth.ok) return auth.response;
  const { supabase, user } = auth;

  const { id: gameId } = await context.params;
  if (!gameIdSchema.safeParse(gameId).success) return apiError("invalid_request");

  // Row Level Security limits this read to the user's own games. A game in the trash counts as missing.
  const { data: gameRow, error: gameError } = await supabase
    .from("games")
    .select("*")
    .eq("id", gameId)
    .is("deleted_at", null)
    .single();

  if (gameError || !gameRow) {
    return apiError("not_found");
  }

  if (gameRow.status === "finished") return apiError("game_finished");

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
    logError("[api/game/phase] Failed to load game state", loadError, { gameId });
    return apiError("unexpected");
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
      logError("[api/game/phase] Failed to advance game", error, { gameId });
    }
    return apiError(code);
  }
}
