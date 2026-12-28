/**
 * POST /api/game/[id]/events/[eventId]/narrative: streams the story text of one saved event.
 * The player asks for the events of a phase one by one, so an event is refused while an earlier one is still waiting.
 * The server builds the prompt, saves the finished AI text and charges the credits; the browser only displays it.
 */

import { after, type NextRequest } from "next/server";
import { createTextStreamResponse } from "ai";
import { describeAiError, generateBarebonesFallback, streamNarrative, type AiUsage } from "@/lib/ai";
import { apiError, authorizeRequest } from "@/lib/api/request";
import { logError } from "@/lib/log-error";
import { claimAiRequest, finishAiRequest, type AiClaim } from "@/lib/persistence/ai-requests";
import { loadEventNarrative, markEventRequested, type EventNarrative } from "@/lib/persistence/narratives";
import { gameIdSchema } from "@/lib/schemas/game";
import { logSecurityEvent } from "@/lib/security-log";
import { createAdminClient } from "@/lib/supabase/admin";

interface RouteContext {
  params: Promise<{ id: string; eventId: string }>;
}

function textResponse(text: string, source: "saved" | "fallback-no-key" | "fallback-limited" | "fallback-error") {
  return new Response(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Narrative-Source": source,
    },
  });
}

export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await authorizeRequest(req);
  if (!auth.ok) return auth.response;
  const { supabase, user } = auth;

  const { id: gameId, eventId } = await context.params;
  if (!gameIdSchema.safeParse(gameId).success || !gameIdSchema.safeParse(eventId).success) {
    return apiError("invalid_request");
  }

  const ref = { gameId, eventId };
  const admin = createAdminClient();

  let narrative: EventNarrative | null;
  let claim: AiClaim;
  try {
    // Row Level Security limits this read to the user's own games.
    narrative = await loadEventNarrative(supabase, ref);
    if (!narrative) return apiError("not_found");
    if (narrative.savedText) return textResponse(narrative.savedText, "saved");
    if (narrative.isTooEarly) return apiError("events_left");
    // Before the text exists, so the game goes on from here even when the AI fails or the player leaves.
    await markEventRequested(admin, eventId);
    if (!process.env.OPENROUTER_API_KEY) {
      return textResponse(generateBarebonesFallback(narrative.request), "fallback-no-key");
    }
    claim = await claimAiRequest(admin, { userId: user.id, story: { eventId, narrator: narrative.narrator } });
  } catch (error) {
    logError("[api/narrative] Failed to load event", error, ref);
    return apiError("unexpected");
  }

  const { request, narrator } = narrative;
  if (claim.status === "limited") {
    logSecurityEvent("ai_limit_reached", { userId: user.id, eventId });
    return textResponse(generateBarebonesFallback(request), "fallback-limited");
  }
  if (claim.status === "no_credits") return apiError("insufficient_credits");
  // "saved": another request finished a moment ago. The browser asks again in both cases and then gets that text.
  if (claim.status !== "granted") return apiError("busy");

  const { claim_id: claimId, credits_left: creditsLeft } = claim;
  const deltas = streamNarrative(request, { narrator });

  // Wait for the first text before responding: until then a failure can still become the fallback.
  let first: IteratorResult<string, AiUsage>;
  try {
    first = await deltas.next();
  } catch (error) {
    console.error("[api/narrative] Generation failed, serving fallback", ref, describeAiError(error));
    await finishAiRequest(admin, claimId, null);
    return textResponse(generateBarebonesFallback(request), "fallback-error");
  }

  // Null once the reader has left. The text is still finished and saved, because the request is already paid for.
  let reader: ReadableStreamDefaultController<string> | null = null;
  const stream = new ReadableStream<string>({
    start(controller) {
      reader = controller;
    },
    cancel() {
      reader = null;
    },
  });

  const writeStory = async () => {
    let text = "";
    let usage: AiUsage;
    try {
      let next = first;
      for (; !next.done; next = await deltas.next()) {
        text += next.value;
        reader?.enqueue(next.value);
      }
      usage = next.value;
    } catch (error) {
      // Part of the text is already sent. Break the stream so the browser knows it is cut off.
      console.error("[api/narrative] Stream failed midway", ref, describeAiError(error));
      await finishAiRequest(admin, claimId, null);
      reader?.error(new Error("The story was cut off"));
      return;
    }

    await finishAiRequest(admin, claimId, { usage, text: text.trim() });
    reader?.close();
  };

  // Keeps the server running until the text is saved, even if the reader leaves.
  const story = writeStory();
  after(() => story);

  return createTextStreamResponse({
    stream,
    headers: { "X-Narrative-Source": "openrouter", "X-Credits-Left": String(creditsLeft) },
  });
}
