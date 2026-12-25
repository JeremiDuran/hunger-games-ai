import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/dal/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/dal/games", () => ({ saveNarrator: vi.fn() }));

import { saveNarrator } from "@/lib/dal/games";
import { getCurrentUser } from "@/lib/dal/session";
import type { ChangeNarratorInput } from "@/lib/schemas/game";
import { TEST_USER } from "@/test/users";
import { changeNarrator } from "../actions";

const gameId = "0b9f7a52-3c1d-4e8f-9a6b-1c2d3e4f5a6b";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue(TEST_USER);
  vi.mocked(saveNarrator).mockResolvedValue(true);
});

describe("changeNarrator", () => {
  it("saves the narrator of the user's own game", async () => {
    expect(await changeNarrator({ gameId, narrator: "standard" })).toEqual({ ok: true });
    expect(saveNarrator).toHaveBeenCalledExactlyOnceWith("user-1", gameId, "standard");
  });

  it("refuses a narrator that does not exist", async () => {
    const input = { gameId, narrator: "free" } as unknown as ChangeNarratorInput; // What a hand-made request can send.
    expect(await changeNarrator(input)).toEqual({ ok: false, error: "invalid" });
    expect(saveNarrator).not.toHaveBeenCalled();
  });

  it("refuses a visitor without a session", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await changeNarrator({ gameId, narrator: "premium" })).toEqual({ ok: false, error: "unauthorized" });
    expect(saveNarrator).not.toHaveBeenCalled();
  });

  it("reports a game that is not there and a save that failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(saveNarrator).mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("database down"));
    expect(await changeNarrator({ gameId, narrator: "premium" })).toEqual({ ok: false, error: "notFound" });
    expect(await changeNarrator({ gameId, narrator: "premium" })).toEqual({ ok: false, error: "failed" });
  });
});
