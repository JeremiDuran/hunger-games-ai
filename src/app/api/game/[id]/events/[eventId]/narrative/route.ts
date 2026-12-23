/**
 * POST /api/game/[id]/events/[eventId]/narrative: streams the story text of one saved event.
 * The server builds the prompt and saves the finished AI text; the browser only displays it.
 */

import { NextRequest, NextResponse } from "next/server";
import { createTextStreamResponse } from "ai";
import { generateBarebonesFallback, streamNarrative } from "@/lib/ai";
import { loadEventNarrative, saveNarrative, type EventNarrative } from "@/lib/persistence/narratives";
import { gameIdSchema } from "@/lib/schemas/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

interface RouteContext {
  params: Promise<{ id: string; eventId: string }>;
}

function textResponse(text: string, source: "saved" | "fallback-no-key" | "fallback-error") {
  return new Response(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Narrative-Source": source,
    },
  });
}

export async function POST(_req: NextRequest, context: RouteContext) {
  const { id: gameId, eventId } = await context.params;

  if (!gameIdSchema.safeParse(gameId).success || !gameIdSchema.safeParse(eventId).success) {
    return NextResponse.json({ error: "Invalid game or event ID" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized: User session required" }, { status: 401 });
  }

  let narrative: EventNarrative | null;
  try {
    // Row Level Security limits this read to the user's own games.
    narrative = await loadEventNarrative(supabase, { gameId, eventId });
  } catch (error) {
    console.error("[api/narrative] Failed to load event", { gameId, eventId }, error);
    return NextResponse.json({ error: "Failed to load the event" }, { status: 500 });
  }

  if (!narrative) {
    return NextResponse.json({ error: "Event not found or access denied" }, { status: 404 });
  }

  const { savedText, request } = narrative;
  if (savedText) return textResponse(savedText, "saved");

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return textResponse(generateBarebonesFallback(request), "fallback-no-key");

  const deltas = streamNarrative(request, { apiKey });

  // Wait for the first text before responding: until then a failure can still become the fallback.
  let first: IteratorResult<string, void>;
  try {
    first = await deltas.next();
  } catch (error) {
    console.error("[api/narrative] Generation failed, serving fallback:", error);
    return textResponse(generateBarebonesFallback(request), "fallback-error");
  }

  let text = "";
  const send = (controller: ReadableStreamDefaultController<string>, delta: string) => {
    text += delta;
    controller.enqueue(delta);
  };

  const stream = new ReadableStream<string>({
    start(controller) {
      if (!first.done) send(controller, first.value);
    },
    async pull(controller) {
      let next: IteratorResult<string, void>;
      try {
        next = await deltas.next();
      } catch (error) {
        // Part of the text is already sent. Break the stream so the browser knows it is cut off.
        console.error("[api/narrative] Stream failed midway:", error);
        controller.error(error);
        return;
      }

      if (!next.done) {
        send(controller, next.value);
        return;
      }

      try {
        await saveNarrative(createAdminClient(), { gameId, eventId }, text.trim());
      } catch (error) {
        // The reader has the full text. The event stays empty, so a later view generates it again.
        console.error("[api/narrative] Failed to save narrative", { gameId, eventId }, error);
      }
      controller.close();
    },
    async cancel() {
      await deltas.return();
    },
  });

  return createTextStreamResponse({
    stream,
    headers: { "X-Narrative-Source": "openrouter" },
  });
}
