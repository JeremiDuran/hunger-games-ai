import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TEST_ARENA, TEST_RULES, TEST_TRIBUTES } from "@/test/game-fixtures";
import { POST } from "../route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/ai", () => ({
  generateCornucopiaDescription: vi.fn().mockResolvedValue("A glittering golden horn."),
}));

const rpc = vi.fn();
const validBody = { arena: TEST_ARENA, rules: TEST_RULES, tributes: TEST_TRIBUTES };

function signIn(user: { id: string } | null) {
  // Only the part of the client this route uses.
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

function post(body: string) {
  return POST(new NextRequest("http://localhost:3000/api/game", { method: "POST", body }));
}

describe("POST /api/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn({ id: "user-123" });
    rpc.mockResolvedValue({ error: null });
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
    ["an unknown rule value", JSON.stringify({ ...validBody, rules: { ...TEST_RULES, pacing: "warp" } })],
  ])("returns 400 for %s and saves nothing", async (_label, body) => {
    expect((await post(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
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
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      "create_game",
      expect.objectContaining({ p_user_id: "user-123" })
    );
  });

  it("returns 500 without database details when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { code: "23514", message: "secret constraint name" } });

    const res = await post(JSON.stringify(validBody));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret constraint name");
  });
});
