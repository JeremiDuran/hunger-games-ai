import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifySession } from "@/lib/dal/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TEST_USER } from "@/test/users";
import { GET } from "../route";

vi.mock("@/lib/dal/session", () => ({ verifySession: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const RECORDS = { sessions: [{ ipAddress: "203.0.113.7", browser: "Test" }], usage: [] };
const rpc = vi.fn();
const loadGame = vi.fn();

/** Answers like the Data API: the same query object for every step, and the rows at the end. */
function query(table: string) {
  const rows = { profiles: { username: "Seneca" }, user_presets: [{ name: "Mine" }], games: [{ id: "g1" }, { id: "g2" }] };
  let isSingleGame = false;
  const steps = {
    select: () => steps,
    eq: () => steps,
    order: () => steps,
    maybeSingle: () => {
      isSingleGame = table === "games";
      return steps;
    },
    throwOnError: async () => (isSingleGame ? loadGame() : { data: rows[table as keyof typeof rows] }),
  };
  return steps;
}

const download = () => GET(new NextRequest("http://localhost:3000/api/account/export"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(verifySession).mockResolvedValue({ user: TEST_USER, isUnknown: false });
  rpc.mockImplementation((name: string) => ({
    throwOnError: async () => ({ data: name === "claim_account_export" ? true : RECORDS }),
  }));
  loadGame.mockResolvedValue({ data: { title: "A game" } });
  vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
  vi.mocked(createClient).mockResolvedValue({ from: query } as unknown as Awaited<ReturnType<typeof createClient>>);
});

describe("GET /api/account/export", () => {
  it("contains the account, the records of the server, presets and every game", async () => {
    const res = await download();
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(await res.json()).toMatchObject({
      account: { id: TEST_USER.id, email: TEST_USER.email },
      serverRecords: RECORDS,
      profile: { username: "Seneca" },
      presets: [{ name: "Mine" }],
      games: [{ title: "A game" }, { title: "A game" }],
    });
    // The admin client reads without Row Level Security, so it must only ever ask for this user.
    for (const [, args] of rpc.mock.calls) expect(args.p_user_id).toBe("user-1");
  });

  it("reads nothing once the daily allowance is used up", async () => {
    rpc.mockReturnValue({ throwOnError: async () => ({ data: false }) });
    expect((await download()).status).toBe(429);
    expect(createClient).toHaveBeenCalledOnce();
    expect(loadGame).not.toHaveBeenCalled();
  });

  it("returns 401 without a session", async () => {
    vi.mocked(verifySession).mockResolvedValue({ user: null, isUnknown: false });
    expect((await download()).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("breaks the download off when a game cannot be read", async () => {
    loadGame.mockResolvedValueOnce({ data: { title: "A game" } }).mockRejectedValueOnce(new Error("down"));
    await expect((await download()).text()).rejects.toThrow();
  });
});
