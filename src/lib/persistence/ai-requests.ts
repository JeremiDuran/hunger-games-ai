/**
 * Asks the database for permission before each AI request, then saves its text and charges its credits.
 * The database does the counting, so limits and balances also hold for requests that arrive at the same time.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  APP_DAILY_AI_BUDGET_USD,
  MAX_AI_ATTEMPTS_PER_EVENT,
  PLAYER_HOURLY_AI_LIMIT,
  UNKNOWN_REQUEST_COST_USD,
} from "@/config/limits";
import { NARRATORS, type Narrator } from "@/config/narrators";
import type { AiUsage } from "@/lib/ai";
import { logError } from "@/lib/log-error";
import type { Database } from "@/types/database";

type AdminClient = SupabaseClient<Database>;

const claimSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("granted"), claim_id: z.number(), credits_left: z.number() }),
  /** The event already has its text, another request is writing it, a limit is reached, or the player cannot pay. */
  z.object({ status: z.enum(["saved", "busy", "limited", "no_credits"]) }),
]);

export type AiClaim = z.infer<typeof claimSchema>;

interface AiClaimRequest {
  userId: string;
  /** The event to write, and the narrator that sets its price. Null for the Cornucopia of a new game, which is free. */
  story: { eventId: string; narrator: Narrator } | null;
}

export async function claimAiRequest(admin: AdminClient, { userId, story }: AiClaimRequest): Promise<AiClaim> {
  const { data } = await admin
    .rpc("claim_ai_request", {
      p_user_id: userId,
      p_event_id: (story?.eventId ?? null) as string, // Generated types cannot express nullable function arguments.
      p_credits: story ? NARRATORS[story.narrator].credits : 0,
      p_user_hourly: PLAYER_HOURLY_AI_LIMIT,
      p_event_attempts: MAX_AI_ATTEMPTS_PER_EVENT,
      p_app_daily_usd: APP_DAILY_AI_BUDGET_USD,
    })
    .single()
    .throwOnError();
  return claimSchema.parse(data);
}

interface AiResult {
  usage: AiUsage;
  /** The story to save in the event of the claim. Leave it out when there is no event. */
  text?: string;
}

/**
 * Pass null when the request failed. Never throws, because the player already has a text at this point: if this fails,
 * the event stays empty, nothing is charged, and a later view generates the text again.
 * A failed request is free for the player but counts for the daily budget, because OpenRouter may have charged for it.
 */
export async function finishAiRequest(admin: AdminClient, claimId: number, result: AiResult | null): Promise<void> {
  const { error } = await admin.rpc("finish_ai_request", {
    p_claim_id: claimId,
    p_usage: {
      model: result?.usage.model,
      input_tokens: result?.usage.inputTokens,
      output_tokens: result?.usage.outputTokens,
      cost_usd: result?.usage.costUsd ?? UNKNOWN_REQUEST_COST_USD,
    },
    p_text: (result?.text ?? null) as string, // Generated types cannot express nullable function arguments.
  });
  if (error) logError("[ai-requests] Could not finish a request", error, { claimId });
}
