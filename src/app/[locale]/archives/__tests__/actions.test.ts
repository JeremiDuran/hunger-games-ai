import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/dal/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/dal/archives", () => ({ curateGames: vi.fn(), deleteTrashedGames: vi.fn() }));

import { refresh } from "next/cache";
import { curateGames, deleteTrashedGames } from "@/lib/dal/archives";
import { getCurrentUser } from "@/lib/dal/session";
import { TEST_GUEST, TEST_MEMBER } from "@/test/users";
import { deleteGames, moveGames, renameGame, setFavorite } from "../actions";

const gameId = "0b9f7a52-3c1d-4e8f-9a6b-1c2d3e4f5a6b";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue(TEST_MEMBER);
  vi.mocked(curateGames).mockResolvedValue(1);
  vi.mocked(deleteTrashedGames).mockResolvedValue(1);
});

describe("archive actions", () => {
  it("saves a trimmed title and refreshes the list", async () => {
    expect(await renameGame({ gameId, title: "  Third Quell  " })).toEqual({ ok: true, count: 1 });
    expect(curateGames).toHaveBeenCalledWith("user-1", [gameId], { title: "Third Quell" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("saves a favourite", async () => {
    await setFavorite({ gameId, isFavorite: true });
    expect(curateGames).toHaveBeenCalledWith("user-1", [gameId], { is_favorite: true });
  });

  it.each([
    ["archive", { archived_at: expect.any(String) }],
    ["unarchive", { archived_at: null }],
    ["trash", { deleted_at: expect.any(String) }],
    ["restore", { deleted_at: null }],
  ] as const)("%s changes only its own column", async (move, changes) => {
    await moveGames({ gameIds: [gameId], move });
    expect(curateGames).toHaveBeenCalledWith("user-1", [gameId], changes);
  });

  it("deletes games for good and refreshes the list", async () => {
    expect(await deleteGames({ gameIds: [gameId] })).toEqual({ ok: true, count: 1 });
    expect(deleteTrashedGames).toHaveBeenCalledWith("user-1", [gameId]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([null, TEST_GUEST])("refuses %o", async (user) => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    expect(await moveGames({ gameIds: [gameId], move: "trash" })).toEqual({ ok: false, error: "unauthorized" });
    expect(await deleteGames({ gameIds: [gameId] })).toEqual({ ok: false, error: "unauthorized" });
    expect(curateGames).not.toHaveBeenCalled();
    expect(deleteTrashedGames).not.toHaveBeenCalled();
  });

  it("refuses invalid input", async () => {
    expect(await renameGame({ gameId, title: "x" })).toEqual({ ok: false, error: "invalid" });
    expect(await moveGames({ gameIds: ["not-a-uuid"], move: "trash" })).toEqual({ ok: false, error: "invalid" });
    expect(await deleteGames({ gameIds: [] })).toEqual({ ok: false, error: "invalid" });
    expect(curateGames).not.toHaveBeenCalled();
    expect(deleteTrashedGames).not.toHaveBeenCalled();
  });

  it("reports a game that is gone, and refreshes the outdated list", async () => {
    vi.mocked(curateGames).mockResolvedValue(0);
    expect(await setFavorite({ gameId, isFavorite: true })).toEqual({ ok: false, error: "notFound" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("reports a failed save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(curateGames).mockRejectedValue(new Error("database down"));
    expect(await setFavorite({ gameId, isFavorite: true })).toEqual({ ok: false, error: "failed" });
  });
});
