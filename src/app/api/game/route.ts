/**
 * POST /api/game: creates a game from the setup wizard state and plays its opening phase.
 */

import { NextRequest, NextResponse } from "next/server";
import { GAME_LIMITS } from "@/config/limits";
import { NARRATORS } from "@/config/narrators";
import { describeAiError, generateCornucopiaDescription, type CornucopiaRequest } from "@/lib/ai";
import { apiError, authorizeRequest, readJsonBody } from "@/lib/api/request";
import { loadCredits } from "@/lib/dal/credits";
import { logError } from "@/lib/log-error";
import { claimAiRequest, finishAiRequest } from "@/lib/persistence/ai-requests";
import { checkGameLimits, createAndSaveGame, GameWriteError } from "@/lib/persistence/game-writes";
import { createGameRequestSchema } from "@/lib/schemas/game";
import { logSecurityEvent } from "@/lib/security-log";
import { createAdminClient } from "@/lib/supabase/admin";

// Far above the largest valid setup: 48 tributes with every field full, in a script with 4 bytes per character.
const MAX_BODY_BYTES = 256 * 1024;

type AdminClient = ReturnType<typeof createAdminClient>;

/** Undefined when the AI is not available or its limit is reached. The engine then uses a built-in description. */
async function describeCornucopia(admin: AdminClient, userId: string, arena: CornucopiaRequest) {
  if (!process.env.OPENROUTER_API_KEY) return undefined;

  const claim = await claimAiRequest(admin, { userId, story: null });
  if (claim.status !== "granted") {
    logSecurityEvent("ai_limit_reached", { userId });
    return undefined;
  }

  try {
    const { text, usage } = await generateCornucopiaDescription(arena);
    await finishAiRequest(admin, claim.claim_id, { usage });
    return text;
  } catch (error) {
    console.warn("[api/game] No AI description of the Cornucopia", describeAiError(error));
    await finishAiRequest(admin, claim.claim_id, null);
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeRequest(req);
  if (!auth.ok) return auth.response;
  const { supabase, user } = auth;

  const body = await readJsonBody(req, MAX_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = createGameRequestSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_request");

  const { arena, rules, tributes, rematchOf } = parsed.data;

  try {
    // The game would pause at its first event.
    const credits = await loadCredits(supabase);
    if (credits.available < NARRATORS[rules.narrator].credits) return apiError("insufficient_credits");

    const admin = createAdminClient();
    // Before the AI request, which would otherwise be spent on a game that cannot be saved.
    await checkGameLimits(admin, { userId: user.id, limits: GAME_LIMITS });

    const cornucopiaDescription = arena.hazards.enableBloodbath
      ? await describeCornucopia(admin, user.id, {
          arenaName: arena.arenaName,
          arenaDescription: arena.arenaDescription,
          narrativeVoice: rules.narrativeVoice,
        })
      : undefined;

    const { gameId, phaseResult } = await createAndSaveGame(admin, {
      userId: user.id,
      arena,
      rules,
      tributes,
      rematchOf,
      cornucopiaDescription,
      limits: GAME_LIMITS,
    });

    return NextResponse.json({
      success: true,
      gameId,
      phaseId: phaseResult.phaseId,
      eventsCount: phaseResult.events.length,
    });
  } catch (error) {
    if (error instanceof GameWriteError && (error.code === "limit_reached" || error.code === "storage_full")) {
      logSecurityEvent("game_limit_reached", { userId: user.id, reason: error.code });
      return apiError(error.code);
    }
    logError("[api/game] Failed to create game", error, { userId: user.id });
    return apiError("unexpected");
  }
}
