/**
 * Hunger Games AI — Narrative Storytelling API Route Handler
 * Next.js 16 App Router POST endpoint for OpenRouter LLM streaming.
 */

import { NextRequest, NextResponse } from "next/server";
import { createTextStreamResponse } from "ai";
import { z } from "zod";
import { narrativeRequestSchema, type NarrativeRequest } from "@/lib/schemas/narrative";
import { streamNarrative, generateBarebonesFallback } from "@/lib/ai";

function fallbackResponse(payload: NarrativeRequest, source: "fallback-no-key" | "fallback-error") {
  return new Response(generateBarebonesFallback(payload), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Narrative-Source": source,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const rawBody: unknown = await req.json();
    const parseResult = narrativeRequestSchema.safeParse(rawBody);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "Invalid narrative event payload",
          details: z.flattenError(parseResult.error),
        },
        { status: 400 }
      );
    }

    const payload = parseResult.data;
    const apiKey = process.env.OPENROUTER_API_KEY;

    // Gracefully handle missing API key by serving barebones fallback immediately
    if (!apiKey) {
      return fallbackResponse(payload, "fallback-no-key");
    }

    const deltas = streamNarrative(payload, { apiKey });

    // Wait for the first text before responding: until then a failure can still become the fallback.
    let first: IteratorResult<string, void>;
    try {
      first = await deltas.next();
    } catch (error) {
      console.error("[api/narrative] Generation failed, serving fallback:", error);
      return fallbackResponse(payload, "fallback-error");
    }

    const stream = new ReadableStream<string>({
      start(controller) {
        if (!first.done) controller.enqueue(first.value);
      },
      async pull(controller) {
        try {
          const next = await deltas.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          // Part of the text is already sent. Break the stream so the client doesn't save a cut-off narrative.
          console.error("[api/narrative] Stream failed midway:", error);
          controller.error(error);
        }
      },
      async cancel() {
        await deltas.return();
      },
    });

    return createTextStreamResponse({
      stream,
      headers: { "X-Narrative-Source": "openrouter" },
    });
  } catch (error) {
    console.error("[api/narrative] Streaming error:", error);
    return NextResponse.json(
      {
        error: "Failed to generate narrative stream",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
