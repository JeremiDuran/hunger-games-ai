/**
 * POST /api/game: creates a game from the setup wizard state and plays its opening phase.
 */

import { NextRequest, NextResponse } from "next/server";
import { ACCOUNT_GAME_LIMITS, GUEST_GAME_LIMITS } from "@/config/limits";
import { describeAiError, generateCornucopiaDescription, type CornucopiaRequest } from "@/lib/ai";
import { apiError, authorizeRequest, readJsonBody } from "@/lib/api/request";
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
async function describeCornucopia(admin: AdminClient, user: { userId: string; isGuest: boolean }, arena: CornucopiaRequest) {
  if (!process.env.OPENROUTER_API_KEY) return undefined;

  const claim = await claimAiRequest(admin, { ...user, eventId: null });
  if (claim.status !== "granted") {
    logSecurityEvent("ai_limit_reached", user);
    return undefined;
  }

  try {
    const { text, usage } = await generateCornucopiaDescription(arena);
    await finishAiRequest(admin, claim.claim_id, usage);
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
  const isGuest = user.isAnonymous;
  const replaceUnfinished = isGuest && parsed.data.replaceUnfinished === true;

  try {
    // The limits below would refuse this too. Asking first tells the guest which game it is.
    if (isGuest && !replaceUnfinished) {
      const { data: unfinished } = await supabase
        .from("games")
        .select("id")
        .neq("status", "finished")
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle()
        .throwOnError();
      if (unfinished) return apiError("active_game", { gameId: unfinished.id });
    }

    const admin = createAdminClient();
    const limits = isGuest ? GUEST_GAME_LIMITS : ACCOUNT_GAME_LIMITS;
    // Before the AI request, which would otherwise be spent on a game that cannot be saved.
    await checkGameLimits(admin, { userId: user.id, limits, replaceUnfinished });

    const cornucopiaDescription = arena.hazards.enableBloodbath
      ? await describeCornucopia(
          admin,
          { userId: user.id, isGuest },
          {
            arenaName: arena.arenaName,
            arenaDescription: arena.arenaDescription,
            narrativeVoice: rules.narrativeVoice,
          }
        )
      : undefined;

    const { gameId, phaseResult } = await createAndSaveGame(admin, {
      userId: user.id,
      arena,
      rules,
      tributes,
      rematchOf,
      cornucopiaDescription,
      limits,
      replaceUnfinished,
    });

    return NextResponse.json({
      success: true,
      gameId,
      phaseId: phaseResult.phaseId,
      eventsCount: phaseResult.events.length,
    });
  } catch (error) {
    if (error instanceof GameWriteError) {
      if (error.code === "active_game") return apiError("active_game");
      if (error.code === "limit_reached" || error.code === "storage_full") {
        logSecurityEvent("game_limit_reached", { userId: user.id, reason: error.code, isGuest });
        return apiError(error.code);
      }
    }
    logError("[api/game] Failed to create game", error, { userId: user.id });
    return apiError("unexpected");
  }
}
