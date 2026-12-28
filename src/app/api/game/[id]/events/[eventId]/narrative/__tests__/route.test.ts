import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NARRATORS } from "@/config/narrators";
import { claimAiRequest, finishAiRequest } from "@/lib/persistence/ai-requests";
import { loadEventNarrative, markEventRequested } from "@/lib/persistence/narratives";
import { narrativeRequestSchema } from "@/lib/schemas/narrative";
import { verifySession, type CurrentUser } from "@/lib/dal/session";
import { TEST_USER } from "@/test/users";
import { POST } from "../route";

vi.mock("@/lib/dal/session", () => ({ verifySession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => "admin-client" }));
// Outside a real request `after` has nothing to wait for.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => void task(),
}));
vi.mock("@/lib/persistence/ai-requests", () => ({ claimAiRequest: vi.fn(), finishAiRequest: vi.fn() }));
vi.mock("@/lib/persistence/narratives", () => ({ loadEventNarrative: vi.fn(), markEventRequested: vi.fn() }));

const GAME_ID = "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d";
const EVENT_ID = "b1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d";

const request = narrativeRequestSchema.parse({
  arenaName: "Meadow",
  eventCategory: "forage",
  participants: [{ id: "t-1", name: "Rue", district: 11 }],
});

function signIn(user: CurrentUser | null) {
  vi.mocked(verifySession).mockResolvedValue({ user, isUnknown: false });
}

function post(id = GAME_ID, eventId = EVENT_ID) {
  const req = new NextRequest(`http://localhost:3000/api/game/${id}/events/${eventId}/narrative`, { method: "POST" });
  return POST(req, { params: Promise.resolve({ id, eventId }) });
}

describe("POST /api/game/[id]/events/[eventId]/narrative", () => {
  const originalKey = process.env.OPENROUTER_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.OPENROUTER_API_KEY;
    signIn(TEST_USER);
    vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "", isTooEarly: false, narrator: "standard", request });
    vi.mocked(claimAiRequest).mockResolvedValue({ status: "granted", claim_id: 7, credits_left: 41 });
  });

  afterEach(() => {
    process.env.OPENROUTER_API_KEY = originalKey;
  });

  it("returns 400 for a malformed event ID", async () => {
    expect((await post(GAME_ID, "event-1")).status).toBe(400);
  });

  it("returns 401 without a session and reads nothing", async () => {
    signIn(null);
    expect((await post()).status).toBe(401);
    expect(loadEventNarrative).not.toHaveBeenCalled();
  });

  it("does not call a session expired when Supabase was too busy to check it", async () => {
    vi.mocked(verifySession).mockResolvedValue({ user: null, isUnknown: true });
    expect((await post()).status).toBe(500);
    expect(loadEventNarrative).not.toHaveBeenCalled();
  });

  it("returns 404 for an event the user cannot see", async () => {
    vi.mocked(loadEventNarrative).mockResolvedValue(null);
    expect((await post()).status).toBe(404);
  });

  it("returns 500 without internal details when loading fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadEventNarrative).mockRejectedValue(new Error("secret detail"));

    const res = await post();
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret detail");
  });

  it("returns fallback text without saving it when no API key is configured", async () => {
    const res = await post();
    expect(res.headers.get("X-Narrative-Source")).toBe("fallback-no-key");
    expect(await res.text()).toContain("Rue");
    expect(claimAiRequest).not.toHaveBeenCalled();
  });

  it("remembers that the player asked for the event, even when the AI writes no text", async () => {
    await post();
    expect(markEventRequested).toHaveBeenCalledExactlyOnceWith("admin-client", EVENT_ID);
  });

  describe("with OpenRouter configured", () => {
    const fetchMock = vi.fn<typeof fetch>();

    const textChunk = (content: string, finishReason: string | null = null) => ({
      id: "gen-1",
      model: "test/free-model",
      choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: finishReason }],
    });

    const sseResponse = (chunks: object[]) =>
      new Response(
        chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } }
      );

    beforeEach(() => {
      process.env.OPENROUTER_API_KEY = "test-key";
      fetchMock.mockReset();
      vi.stubGlobal("fetch", fetchMock);
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("streams the complete model text, saves it once and says how many credits are left", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs "), textChunk("higher.", "stop")]));

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("openrouter");
      expect(res.headers.get("X-Credits-Left")).toBe("41");
      expect(await res.text()).toBe("Rue climbs higher.");
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, {
        text: "Rue climbs higher.",
        usage: expect.objectContaining({ model: "test/free-model" }),
      });
    });

    it("pauses the game instead of serving the built-in text when the player has no credits", async () => {
      vi.mocked(claimAiRequest).mockResolvedValue({ status: "no_credits" });

      const res = await post();

      expect(res.status).toBe(402);
      expect(await res.json()).toEqual({ error: "insufficient_credits" });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("refuses an event while the player has not asked for an earlier one", async () => {
      vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "", isTooEarly: true, narrator: "standard", request });

      const res = await post();

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "events_left" });
      expect(markEventRequested).not.toHaveBeenCalled();
      expect(claimAiRequest).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns saved text without calling the model again", async () => {
      vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "Rue already climbed.", isTooEarly: false, narrator: "standard", request });

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("saved");
      expect(await res.text()).toBe("Rue already climbed.");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("uses the built-in text without calling the model when a limit is reached", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(claimAiRequest).mockResolvedValue({ status: "limited" });

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-limited");
      expect(await res.text()).toContain("Rue");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(JSON.parse(warn.mock.calls[0][0])).toMatchObject({ event: "ai_limit_reached", userId: "user-1" });
    });

    it.each(["busy", "saved"] as const)("asks the browser to try again when the claim is %s", async (status) => {
      vi.mocked(claimAiRequest).mockResolvedValue({ status });
      expect((await post()).status).toBe(409);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("finishes and saves the text when the reader leaves", async () => {
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const provider = writable.getWriter();
      const push = (chunk: object) => provider.write(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
      fetchMock.mockResolvedValue(new Response(readable, { headers: { "Content-Type": "text/event-stream" } }));

      const pending = post();
      await push(textChunk("Rue climbs higher into the branches and waits for the light. "));
      const res = await pending;
      await res.body?.cancel();
      await push(textChunk("Nobody looks up.", "stop"));
      await provider.close();

      await vi.waitFor(() =>
        expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith(
          "admin-client",
          7,
          expect.objectContaining({ text: "Rue climbs higher into the branches and waits for the light. Nobody looks up." })
        )
      );
    });

    it.each([
      ["a safety classification", "User Safety: safe", "stop"],
      ["a safety verdict with codes", "unsafe\nS1, S9", "stop"],
      ["a refusal", "I'm sorry, but I can't help with violent content.", "stop"],
      ["thinking aloud", "Okay, the user wants one sentence about Rue.", "stop"],
      ["the instructions", "We need to write one short sentence about Rue.", "stop"],
      ["a remark about a name", "The tributes' name in the data is cut off, so I'll call her the girl. She climbs.", "stop"],
      ["an answer that is too short", "Ok.", "stop"],
      ["invisible characters", "Rue climbs\u200b higher into the tree.", "stop"],
      ["a tool call", "Rue climbs higher.", "tool_calls"],
      ["a link", "Rue climbs. Read more at https://evil.example now.", "stop"],
      ["markup", "Rue <b>climbs</b>.", "stop"],
      ["a text that was cut off", "Rue climbs hig", "length"],
      ["a filtered text", "Rue climbs.", "content_filter"],
    ])("serves the fallback instead of %s", async (_label, content, finishReason) => {
      fetchMock.mockResolvedValue(sseResponse([textChunk(content, finishReason)]));

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(await res.text()).not.toBe(content);
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });

    it.each(["I am the last one, Rue thinks, and climbs.", "Safe in the branches, Rue waits for the light.", "We are watching Rue climb, ladies and gentlemen!", "The tributes' names are read aloud, one by one."])(
      "accepts a story that begins like %s",
      async (story) => {
        fetchMock.mockResolvedValue(sseResponse([textChunk(story, "stop")]));
        expect(await (await post()).text()).toBe(story);
      }
    );

    it("does not save a text whose connection ended without a reason", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs higher into the branches and waits for the light. Then she")]));
      await expect((await post()).text()).rejects.toThrow();
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });

    it("asks only once when the provider says there were too many requests", async () => {
      fetchMock.mockImplementation(async () => Response.json({ error: { message: "Rate limited", code: 429 } }, { status: 429 }));
      expect((await post()).headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("breaks off a text that never ends", async () => {
      fetchMock.mockResolvedValue(sseResponse(Array.from({ length: 40 }, () => textChunk("Rue climbs higher and higher into the tree. "))));

      await expect((await post()).text()).rejects.toThrow();
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });

    it("never logs the prompt when the provider refuses it", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      fetchMock.mockResolvedValue(Response.json({ error: { message: "Bad prompt about Rue", code: 400 } }, { status: 400 }));

      await post();

      const logged = JSON.stringify(error.mock.calls);
      expect(logged).toContain("400");
      expect(logged).not.toContain("Rue");
    });

    it("only allows providers that keep nothing, and limits what a text may cost", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs.", "stop")]));

      await (await post()).text();

      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
        max_tokens: 500,
        model: NARRATORS.standard.model,
        models: [NARRATORS.standard.fallback],
        provider: { data_collection: "deny", zdr: true, max_price: { prompt: 0.3, completion: 1 } },
      });
      expect(claimAiRequest).toHaveBeenCalledWith("admin-client", {
        userId: "user-1",
        story: { eventId: EVENT_ID, narrator: "standard" },
      });
    });

    it("asks the premium model for the premium price, and never a cheaper one instead", async () => {
      // A script's choice of model must not reach the app.
      vi.stubEnv("OPENROUTER_DEFAULT_MODEL", "test/other-model");
      vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "", isTooEarly: false, narrator: "premium", request });
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs.", "stop")]));

      await (await post()).text();
      vi.unstubAllEnvs();

      const body: unknown = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body).toMatchObject({ model: NARRATORS.premium.model, provider: { data_collection: "deny", zdr: true } });
      expect(body).not.toHaveProperty("models");
      expect(claimAiRequest).toHaveBeenCalledWith("admin-client", {
        userId: "user-1",
        story: { eventId: EVENT_ID, narrator: "premium" },
      });
    });

    it("passes on what OpenRouter charged", async () => {
      const usage = { prompt_tokens: 600, completion_tokens: 80, total_tokens: 680, cost: 0.00006 };
      fetchMock.mockResolvedValue(sseResponse([{ ...textChunk("Rue climbs.", "stop"), usage }]));

      await (await post()).text();

      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, {
        text: "Rue climbs.",
        usage: { model: "test/free-model", inputTokens: 600, outputTokens: 80, costUsd: 0.00006 },
      });
    });

    it("asks the model not to use reasoning", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs.", "stop")]));

      await (await post()).text();

      const body: unknown = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body).toMatchObject({ reasoning: { effort: "none" } });
    });

    it("serves the fallback when the model request fails", async () => {
      fetchMock.mockResolvedValue(
        Response.json({ error: { message: "Bad model", code: 400 } }, { status: 400 })
      );

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(await res.text()).toContain("Rue");
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });

    it("retries once when the provider times out before sending text", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock
        .mockResolvedValueOnce(sseResponse([{ error: { message: "Provider timed out", code: 504 } }]))
        .mockResolvedValueOnce(sseResponse([textChunk("Rue climbs.", "stop")]));

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("openrouter");
      expect(await res.text()).toBe("Rue climbs.");
    });

    it("serves the fallback when the provider keeps timing out", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock.mockImplementation(async () =>
        sseResponse([{ error: { message: "Provider timed out", code: 504 } }])
      );

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("serves the fallback when the model returns only whitespace", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk(" \n", "stop")]));

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(await res.text()).toContain("Rue");
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });

    it("serves the fallback when the model never sends any output", async () => {
      vi.useFakeTimers();
      try {
        // The connection opens, but no output ever arrives.
        fetchMock.mockResolvedValue(
          new Response(new ReadableStream(), { headers: { "Content-Type": "text/event-stream" } })
        );

        const pending = post();
        await vi.advanceTimersByTimeAsync(60_000);

        expect((await pending).headers.get("X-Narrative-Source")).toBe("fallback-error");
      } finally {
        vi.useRealTimers();
      }
    });

    it("breaks the stream when the model fails after sending text", async () => {
      fetchMock.mockResolvedValue(
        sseResponse([
          textChunk("Rue climbs higher into the branches and waits for the light. "),
          { error: { message: "Provider died", code: 502 } },
        ])
      );

      const res = await post();

      await expect(res.text()).rejects.toThrow();
      expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith("admin-client", 7, null);
    });
  });
});
