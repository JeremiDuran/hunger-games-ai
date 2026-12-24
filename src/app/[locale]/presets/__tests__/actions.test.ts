import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/dal/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/dal/presets", () => ({
  createPreset: vi.fn(),
  renamePreset: vi.fn(),
  deletePreset: vi.fn(),
  loadPreset: vi.fn(),
}));

import { refresh } from "next/cache";
import * as dal from "@/lib/dal/presets";
import { getCurrentUser } from "@/lib/dal/session";
import { TEST_ARENA, TEST_RULES, TEST_TRIBUTES } from "@/test/game-fixtures";
import { TEST_GUEST, TEST_MEMBER } from "@/test/users";
import { deletePreset, loadPreset, renamePreset, savePreset } from "../actions";

const presetId = "0b9f7a52-3c1d-4e8f-9a6b-1c2d3e4f5a6b";
const arenaPreset = { kind: "arena" as const, name: "  Lava  ", draft: { arena: TEST_ARENA, rules: TEST_RULES } };
const roster = { totalTributes: 24, tributesPerDistrict: 2 as const, districtCount: 12, tributes: TEST_TRIBUTES };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue(TEST_MEMBER);
  vi.mocked(dal.createPreset).mockResolvedValue("saved");
});

describe("preset actions", () => {
  it("saves an arena preset with a trimmed name", async () => {
    expect(await savePreset(arenaPreset)).toEqual({ ok: true });
    expect(dal.createPreset).toHaveBeenCalledWith("user-1", { ...arenaPreset, name: "Lava" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("saves a roster preset", async () => {
    expect(await savePreset({ kind: "roster", name: "Mine", draft: { tributes: roster } })).toEqual({ ok: true });
  });

  it.each([
    ["an empty name", { ...arenaPreset, name: "  " }],
    ["a name that is too long", { ...arenaPreset, name: "x".repeat(61) }],
    [
      "a roster with missing tributes",
      { kind: "roster" as const, name: "Mine", draft: { tributes: { ...roster, tributes: TEST_TRIBUTES.slice(2) } } },
    ],
  ])("refuses %s", async (_label, input) => {
    expect(await savePreset(input)).toEqual({ ok: false, error: "invalid" });
    expect(dal.createPreset).not.toHaveBeenCalled();
  });

  it.each(["nameTaken", "limitReached", "tooLarge"] as const)("reports %s", async (refusal) => {
    vi.mocked(dal.createPreset).mockResolvedValue(refusal);
    expect(await savePreset(arenaPreset)).toEqual({ ok: false, error: refusal });
  });

  it.each([null, TEST_GUEST])("refuses %o", async (user) => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    const refused = { ok: false, error: "unauthorized" };
    expect(await savePreset(arenaPreset)).toEqual(refused);
    expect(await renamePreset({ presetId, name: "New" })).toEqual(refused);
    expect(await deletePreset(presetId)).toEqual(refused);
    expect(await loadPreset(presetId)).toEqual(refused);
  });

  it("reports a preset that is gone", async () => {
    vi.mocked(dal.loadPreset).mockResolvedValue(null);
    vi.mocked(dal.deletePreset).mockResolvedValue(false);
    expect(await loadPreset(presetId)).toEqual({ ok: false, error: "notFound" });
    expect(await deletePreset(presetId)).toEqual({ ok: false, error: "notFound" });
  });
});
