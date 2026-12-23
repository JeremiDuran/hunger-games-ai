/**
 * POST /api/game: creates a game from the setup wizard state and plays its opening phase.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateCornucopiaDescription } from "@/lib/ai";
import { createAndSaveGame } from "@/lib/persistence/game-writes";
import { createGameRequestSchema } from "@/lib/schemas/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized: User session required" }, { status: 401 });
  }

  // Invalid JSON becomes null, which the schema rejects like any other bad body.
  const body: unknown = await req.json().catch(() => null);
  const parsed = createGameRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid game setup", details: z.flattenError(parsed.error) },
      { status: 400 }
    );
  }

  const { arena, rules, tributes, rematchOf } = parsed.data;

  try {
    const cornucopiaDescription = arena.hazards.enableBloodbath
      ? await generateCornucopiaDescription({
          arenaName: arena.arenaName,
          arenaDescription: arena.arenaDescription,
          narrativeVoice: rules.narrativeVoice,
        })
      : undefined;

    const { gameId, phaseResult } = await createAndSaveGame(createAdminClient(), {
      userId: user.id,
      arena,
      rules,
      tributes,
      rematchOf,
      cornucopiaDescription,
    });

    return NextResponse.json({
      success: true,
      gameId,
      phaseId: phaseResult.phaseId,
      eventsCount: phaseResult.events.length,
    });
  } catch (error) {
    console.error("[api/game] Failed to create game", { userId: user.id }, error);
    return NextResponse.json({ error: "Failed to create game" }, { status: 500 });
  }
}
