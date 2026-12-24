import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateCornucopiaDescription } from "@/lib/ai";
import { verifySession, type CurrentUser } from "@/lib/dal/session";
import { claimAiRequest, finishAiRequest } from "@/lib/persistence/ai-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TEST_ARENA, TEST_RULES, TEST_TRIBUTES } from "@/test/game-fixtures";
import { TEST_GUEST, TEST_MEMBER } from "@/test/users";
import { POST } from "../route";

vi.mock("@/lib/dal/session", () => ({ verifySession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  generateCornucopiaDescription: vi.fn(),
}));
vi.mock("@/lib/persistence/ai-requests", () => ({ claimAiRequest: vi.fn(), finishAiRequest: vi.fn() }));

const rpc = vi.fn();
const findUnfinishedGame = vi.fn();
const usage = { model: "test/free-model", inputTokens: 10, outputTokens: 5 };
const validBody = { arena: TEST_ARENA, rules: TEST_RULES, tributes: TEST_TRIBUTES };

/** The arguments of each call of one database function. */
const argsOf = (name: string) => rpc.mock.calls.filter(([fn]) => fn === name).map(([, args]) => args);

function signIn(user: CurrentUser | null) {
  vi.mocked(verifySession).mockResolvedValue({ user, isUnknown: false });
  // Only the part of the client this route uses.
  const query = {
    select: () => query,
    neq: () => query,
    is: () => query,
    limit: () => query,
    maybeSingle: () => query,
    throwOnError: findUnfinishedGame,
  };
  vi.mocked(createClient).mockResolvedValue({
    from: () => query,
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

function post(body: string) {
  return POST(new NextRequest("http://localhost:3000/api/game", { method: "POST", body }));
}

describe("POST /api/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn(TEST_MEMBER);
    rpc.mockResolvedValue({ error: null });
    findUnfinishedGame.mockResolvedValue({ data: null });
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.mocked(claimAiRequest).mockResolvedValue({ status: "granted", claim_id: 7 });
    vi.mocked(generateCornucopiaDescription).mockResolvedValue({ text: "A glittering golden horn.", usage });
    vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
  });

  it("returns 401 without a session", async () => {
    signIn(null);
    expect((await post(JSON.stringify(validBody))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON", "{"],
    ["an empty object", "{}"],
    ["too few tributes", JSON.stringify({ ...validBody, tributes: TEST_TRIBUTES.slice(0, 2) })],
    ["an odd number of tributes", JSON.stringify({ ...validBody, tributes: TEST_TRIBUTES.slice(0, 23) })],
    ["a malformed rematch ID", JSON.stringify({ ...validBody, rematchOf: "game-1" })],
    [
      "more custom NPCs than allowed",
      JSON.stringify({
        ...validBody,
        rules: { ...TEST_RULES, customNpcs: Array(11).fill({ name: "Wolf", description: "Fast" }) },
      }),
    ],
    ["an unknown rule value", JSON.stringify({ ...validBody, rules: { ...TEST_RULES, pacing: "warp" } })],
  ])("returns 400 for %s and saves nothing", async (_label, body) => {
    expect((await post(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns 413 for a body over 256 KB", async () => {
    expect((await post(JSON.stringify({ ...validBody, padding: "x".repeat(256 * 1024) }))).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses requests sent by another site", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const req = new NextRequest("http://localhost:3000/api/game", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
      body: JSON.stringify(validBody),
    });

    expect((await POST(req)).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    expect(JSON.parse(warn.mock.calls[0][0])).toMatchObject({
      type: "security",
      event: "cross_site_request_blocked",
      route: "/api/game",
    });
  });

  it("links a rematch to its original game", async () => {
    const rematchOf = "0b9f7a52-3c1d-4e8f-9a6b-1c2d3e4f5a6b";
    expect((await post(JSON.stringify({ ...validBody, rematchOf }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "create_game",
      expect.objectContaining({ p_game: expect.objectContaining({ rematch_of: rematchOf }) })
    );
  });

  it("creates the game for the signed-in user, ignoring any owner in the body", async () => {
    const res = await post(JSON.stringify({ ...validBody, userId: "someone-else" }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({ success: true, gameId: expect.any(String), phaseId: expect.any(String) });
    expect(data.eventsCount).toBeGreaterThan(0);
    expect(argsOf("create_game")).toEqual([expect.objectContaining({ p_user_id: "user-1" })]);
  });

  it("records the AI request for the Cornucopia", async () => {
    await post(JSON.stringify(validBody));
    expect(claimAiRequest).toHaveBeenCalledWith(expect.anything(), { userId: "user-1", isGuest: false, eventId: null });
    expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith(expect.anything(), 7, usage);
    expect(argsOf("create_game")[0].p_game.settings.cornucopia_description).toBe("A glittering golden horn.");
  });

  it("creates the game without the AI when a limit is reached", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(claimAiRequest).mockResolvedValue({ status: "limited" });

    expect((await post(JSON.stringify(validBody))).status).toBe(200);
    expect(generateCornucopiaDescription).not.toHaveBeenCalled();
  });

  it("creates the game when the AI fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(generateCornucopiaDescription).mockRejectedValue(new Error("down"));

    expect((await post(JSON.stringify(validBody))).status).toBe(200);
    expect(finishAiRequest).toHaveBeenCalledExactlyOnceWith(expect.anything(), 7, null);
  });

  it("applies the account limits to an account, which may not replace games", async () => {
    await post(JSON.stringify({ ...validBody, replaceUnfinished: true }));
    expect(argsOf("create_game")[0].p_limits).toEqual({
      max_daily: 20,
      max_stored: 100,
      max_unfinished: null,
      replace_unfinished: false,
    });
    expect(findUnfinishedGame).not.toHaveBeenCalled();
  });

  it("asks a guest what to do with an unfinished game before calling the AI", async () => {
    signIn(TEST_GUEST);
    findUnfinishedGame.mockResolvedValue({ data: { id: "game-7" } });

    const res = await post(JSON.stringify(validBody));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "active_game", gameId: "game-7" });
    expect(generateCornucopiaDescription).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("replaces a guest's unfinished game when they agree", async () => {
    signIn(TEST_GUEST);
    findUnfinishedGame.mockResolvedValue({ data: { id: "game-7" } });

    expect((await post(JSON.stringify({ ...validBody, replaceUnfinished: true }))).status).toBe(200);
    expect(argsOf("create_game")[0].p_limits).toEqual({
      max_daily: 5,
      max_stored: 10,
      max_unfinished: 1,
      replace_unfinished: true,
    });
  });

  it.each([
    ["PT423", 409, "active_game"],
    ["PT429", 429, "limit_reached"],
    ["PT507", 507, "storage_full"],
  ])("answers database error %s with status %i", async (code, status, error) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { code, message: "internal message" } });

    const res = await post(JSON.stringify(validBody));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("check_game_limits", expect.anything());
    expect(claimAiRequest).not.toHaveBeenCalled();
  });

  it("checks the same limits before the AI request as when it saves the game", async () => {
    await post(JSON.stringify(validBody));
    expect(argsOf("check_game_limits")).toEqual([
      { p_user_id: "user-1", p_limits: argsOf("create_game")[0].p_limits },
    ]);
  });

  it("returns 500 without database details when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { code: "23514", message: "secret constraint name" } });

    const res = await post(JSON.stringify(validBody));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret constraint name");
  });
});
