/**
 * Asks the database for permission before each AI request and records how it ended.
 * The database counts the requests, so limits also hold for requests that arrive at the same time.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  ACCOUNT_AI_LIMITS,
  ALL_GUESTS_DAILY_AI_LIMIT,
  APP_DAILY_AI_LIMIT,
  GUEST_AI_LIMITS,
  MAX_AI_ATTEMPTS_PER_EVENT,
} from "@/config/limits";
import type { AiUsage } from "@/lib/ai";
import { logError } from "@/lib/log-error";
import type { Database } from "@/types/database";

type AdminClient = SupabaseClient<Database>;

const claimSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("granted"), claim_id: z.number() }),
  /** The event already has its text, another request is writing it, or an allowance is used up. */
  z.object({ status: z.enum(["saved", "busy", "limited"]) }),
]);

export type AiClaim = z.infer<typeof claimSchema>;

interface AiClaimRequest {
  userId: string;
  isGuest: boolean;
  /** Null for the Cornucopia of a game that does not exist yet. */
  eventId: string | null;
}

export async function claimAiRequest(admin: AdminClient, { userId, isGuest, eventId }: AiClaimRequest): Promise<AiClaim> {
  const limits = isGuest ? GUEST_AI_LIMITS : ACCOUNT_AI_LIMITS;
  const { data } = await admin
    .rpc("claim_ai_request", {
      p_user_id: userId,
      p_is_guest: isGuest,
      p_event_id: eventId as string, // Generated types cannot express nullable function arguments.
      p_user_hourly: limits.hourly,
      p_user_daily: limits.daily,
      p_guests_daily: ALL_GUESTS_DAILY_AI_LIMIT,
      p_app_daily: APP_DAILY_AI_LIMIT,
      p_event_attempts: MAX_AI_ATTEMPTS_PER_EVENT,
    })
    .single()
    .throwOnError();
  return claimSchema.parse(data);
}

/** Pass null as `usage` when the request failed. Never throws: the player already has a text at this point. */
export async function finishAiRequest(admin: AdminClient, claimId: number, usage: AiUsage | null): Promise<void> {
  const { error } = await admin
    .from("usage_ledger")
    .update({
      finished_at: new Date().toISOString(),
      outcome: usage ? "saved" : "failed",
      model: usage?.model,
      input_tokens: usage?.inputTokens,
      output_tokens: usage?.outputTokens,
    })
    .eq("id", claimId);
  if (error) logError("[ai-requests] Could not record how a request ended", error, { claimId });
}
