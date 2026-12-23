import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEventNarrative, saveNarrative } from "@/lib/persistence/narratives";
import { narrativeRequestSchema } from "@/lib/schemas/narrative";
import { createClient } from "@/lib/supabase/server";
import { POST } from "../route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => "admin-client" }));
vi.mock("@/lib/persistence/narratives", () => ({ loadEventNarrative: vi.fn(), saveNarrative: vi.fn() }));

const GAME_ID = "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d";
const EVENT_ID = "b1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d";

const request = narrativeRequestSchema.parse({
  arenaName: "Meadow",
  eventCategory: "forage",
  participants: [{ id: "t-1", name: "Rue", district: 11 }],
});

function signIn(user: { id: string } | null) {
  // Only the part of the client this route uses.
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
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
    signIn({ id: "user-1" });
    vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "", request });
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
    expect(saveNarrative).not.toHaveBeenCalled();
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

    it("streams the complete model text and saves it once", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs "), textChunk("higher.", "stop")]));

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("openrouter");
      expect(await res.text()).toBe("Rue climbs higher.");
      expect(saveNarrative).toHaveBeenCalledExactlyOnceWith(
        "admin-client",
        { gameId: GAME_ID, eventId: EVENT_ID },
        "Rue climbs higher."
      );
    });

    it("still delivers the text when saving it fails", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs.", "stop")]));
      vi.mocked(saveNarrative).mockRejectedValueOnce(new Error("database down"));

      expect(await (await post()).text()).toBe("Rue climbs.");
    });

    it("returns saved text without calling the model again", async () => {
      vi.mocked(loadEventNarrative).mockResolvedValue({ savedText: "Rue already climbed.", request });

      const res = await post();

      expect(res.headers.get("X-Narrative-Source")).toBe("saved");
      expect(await res.text()).toBe("Rue already climbed.");
      expect(fetchMock).not.toHaveBeenCalled();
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
      expect(saveNarrative).not.toHaveBeenCalled();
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
      expect(saveNarrative).not.toHaveBeenCalled();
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
        sseResponse([textChunk("Rue climbs "), { error: { message: "Provider died", code: 502 } }])
      );

      const res = await post();

      await expect(res.text()).rejects.toThrow();
      expect(saveNarrative).not.toHaveBeenCalled();
    });
  });
});
