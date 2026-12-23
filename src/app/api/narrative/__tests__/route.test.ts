import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

describe("POST /api/narrative Route Handler", () => {
  const originalKey = process.env.OPENROUTER_API_KEY;

  beforeEach(() => {
    delete process.env.OPENROUTER_API_KEY;
  });

  afterEach(() => {
    process.env.OPENROUTER_API_KEY = originalKey;
  });

  it("returns 400 Bad Request if payload fails validation", async () => {
    const invalidReq = new NextRequest("http://localhost:3000/api/narrative", {
      method: "POST",
      body: JSON.stringify({
        participants: [], // Invalid: empty array
      }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(invalidReq);
    expect(res.status).toBe(400);

    const json = await res.json();
    expect(json.error).toBe("Invalid narrative event payload");
    expect(json.details).toBeDefined();
  });

  it("returns fallback text with 200 OK when OPENROUTER_API_KEY is not configured", async () => {
    const validReq = new NextRequest("http://localhost:3000/api/narrative", {
      method: "POST",
      body: JSON.stringify({
        simulationTitle: "The 74th Hunger Games",
        arenaName: "Meadow",
        eventCategory: "combat",
        outcomeType: "death",
        participants: [
          { id: "t-1", name: "Cato", district: 2 },
          { id: "t-2", name: "Thresh", district: 11 },
        ],
        stateDelta: {
          fatalities: ["t-1"],
          healthChanges: { "t-1": -50 },
          sanityChanges: {},
        },
      }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(validReq);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Narrative-Source")).toBe("fallback-no-key");

    const text = await res.text();
    expect(text).toContain("Meadow");
    expect(text).toContain("Cato");
    expect(text).toContain("cannon blast");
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

    const narrativeRequest = () =>
      new NextRequest("http://localhost:3000/api/narrative", {
        method: "POST",
        body: JSON.stringify({
          arenaName: "Meadow",
          eventCategory: "forage",
          participants: [{ id: "t-1", name: "Rue", district: 11 }],
        }),
      });

    beforeEach(() => {
      process.env.OPENROUTER_API_KEY = "test-key";
      fetchMock.mockReset();
      vi.stubGlobal("fetch", fetchMock);
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("streams the complete model text", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs "), textChunk("higher.", "stop")]));

      const res = await POST(narrativeRequest());

      expect(res.headers.get("X-Narrative-Source")).toBe("openrouter");
      expect(await res.text()).toBe("Rue climbs higher.");
    });

    it("asks the model not to use reasoning", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk("Rue climbs.", "stop")]));

      await (await POST(narrativeRequest())).text();

      const body: unknown = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body).toMatchObject({ reasoning: { effort: "none" } });
    });

    it("serves the fallback when the model request fails", async () => {
      fetchMock.mockResolvedValue(
        Response.json({ error: { message: "Bad model", code: 400 } }, { status: 400 })
      );

      const res = await POST(narrativeRequest());

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(await res.text()).toContain("Rue");
    });

    it("retries once when the provider times out before sending text", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock
        .mockResolvedValueOnce(sseResponse([{ error: { message: "Provider timed out", code: 504 } }]))
        .mockResolvedValueOnce(sseResponse([textChunk("Rue climbs.", "stop")]));

      const res = await POST(narrativeRequest());

      expect(res.headers.get("X-Narrative-Source")).toBe("openrouter");
      expect(await res.text()).toBe("Rue climbs.");
    });

    it("serves the fallback when the provider keeps timing out", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock.mockImplementation(async () =>
        sseResponse([{ error: { message: "Provider timed out", code: 504 } }])
      );

      const res = await POST(narrativeRequest());

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("serves the fallback when the model returns only whitespace", async () => {
      fetchMock.mockResolvedValue(sseResponse([textChunk(" \n", "stop")]));

      const res = await POST(narrativeRequest());

      expect(res.headers.get("X-Narrative-Source")).toBe("fallback-error");
      expect(await res.text()).toContain("Rue");
    });

    it("serves the fallback when the model never sends any output", async () => {
      vi.useFakeTimers();
      try {
        // The connection opens, but no output ever arrives.
        fetchMock.mockResolvedValue(
          new Response(new ReadableStream(), { headers: { "Content-Type": "text/event-stream" } })
        );

        const pending = POST(narrativeRequest());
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

      const res = await POST(narrativeRequest());

      await expect(res.text()).rejects.toThrow();
    });
  });
});
