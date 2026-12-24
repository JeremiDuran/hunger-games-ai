import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_GAME_LIMITS } from "@/config/limits";
import type { AdvancePhaseInput } from "@/lib/engine/orchestrator";
import { TEST_ARENA, TEST_RULES, TEST_TRIBUTES } from "@/test/game-fixtures";
import type { Database } from "@/types/database";
import { advanceAndSavePhase, createAndSaveGame, GameWriteError } from "../game-writes";

const NEW_MUTT = { name: "Ash Stalker", description: "Hides in the smoke." };
const engine = vi.hoisted(() => ({ spawnMutt: false }));

// Whether a mutt appears is random, so the test decides. Everything else is the real engine.
vi.mock("@/lib/engine/orchestrator", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/engine/orchestrator")>();
  return {
    ...actual,
    advanceGamePhase: (input: AdvancePhaseInput) => {
      if (engine.spawnMutt) input.gameState.settings.customNpcs?.push(NEW_MUTT);
      return actual.advanceGamePhase(input);
    },
  };
});

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** A real client whose network layer records each call and returns the given answer. */
function fakeAdmin(status = 200, body: unknown = null) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const admin = createClient<Database>("http://localhost:54321", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async (url, init) => {
        calls.push({ fn: String(url).split("/rpc/")[1], args: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify(body), { status });
      },
    },
  });
  return { admin, calls };
}

const newGame = {
  userId: "user-1",
  arena: TEST_ARENA,
  rules: TEST_RULES,
  tributes: TEST_TRIBUTES,
  limits: GUEST_GAME_LIMITS,
};

async function startGame() {
  const { nextGameState } = await createAndSaveGame(fakeAdmin().admin, newGame);
  return nextGameState;
}

beforeEach(() => {
  engine.spawnMutt = false;
});

describe("createAndSaveGame", () => {
  it("saves the game, roster and opening phase in one call", async () => {
    const { admin, calls } = fakeAdmin();
    const { gameId } = await createAndSaveGame(admin, {
      ...newGame,
      cornucopiaDescription: "A horn on a basalt island.",
    });

    expect(calls).toHaveLength(1);
    const { fn, args } = calls[0];
    expect(fn).toBe("create_game");
    expect(args.p_user_id).toBe("user-1");
    expect(args.p_game).toMatchObject({
      id: gameId,
      arena_name: TEST_ARENA.arenaName,
      settings: { cornucopia_description: "A horn on a basalt island." },
    });
    expect(args.p_phase).toMatchObject({ game_id: gameId, phase_type: "bloodbath", phase_order: 1 });
    expect(args.p_limits).toEqual({ max_daily: 5, max_stored: 10, max_unfinished: 1, replace_unfinished: false });
  });

  it("gives every tribute a database ID that the saved results use too", async () => {
    const { admin, calls } = fakeAdmin();
    await createAndSaveGame(admin, newGame);

    const roster = calls[0].args.p_roster as { id: string }[];
    const updates = calls[0].args.p_tributes as { id: string }[];
    const rosterIds = roster.map(({ id }) => id);

    expect(new Set(rosterIds).size).toBe(TEST_TRIBUTES.length);
    expect(rosterIds.every((id) => UUID.test(id))).toBe(true);
    expect(updates.map(({ id }) => id).sort()).toEqual([...rosterIds].sort());
  });
});

describe("advanceAndSavePhase", () => {
  it("sends only the mutts that appeared in this phase", async () => {
    const gameState = await startGame();
    gameState.settings.customNpcs = [{ name: "Lava Hound", description: "Hunts by heat." }];
    engine.spawnMutt = true;

    const { admin, calls } = fakeAdmin();
    await advanceAndSavePhase(admin, { userId: "user-1", gameState });

    expect(calls[0].fn).toBe("commit_game_phase");
    const sent = calls[0].args.p_new_npcs as { name: string }[];
    expect(sent[0]).toEqual(NEW_MUTT);
    expect(sent.map(({ name }) => name)).not.toContain("Lava Hound");
  });

  it("saves a pact that ends now with the real phase ID and keeps older phase IDs", async () => {
    const gameState = await startGame();
    const [first, second, third] = Array.from(gameState.tributes.keys());
    const formedPhaseId = crypto.randomUUID();
    const pact = {
      gameId: gameState.gameId,
      name: "Survival Pact",
      status: "dissolved" as const,
      formedPhaseId,
      betrayedByTributeId: null,
      cohesion: 0,
    };
    const endedNow = { ...pact, id: crypto.randomUUID(), tributeIds: [first, second], dissolvedPhaseId: "phase-a1b2c3-d1" };
    const endedEarlier = { ...pact, id: crypto.randomUUID(), tributeIds: [first, third], dissolvedPhaseId: formedPhaseId };
    gameState.alliances = new Map([endedNow, endedEarlier].map((alliance) => [alliance.id, alliance]));

    const { admin, calls } = fakeAdmin();
    const { phaseResult } = await advanceAndSavePhase(admin, { userId: "user-1", gameState });

    const saved = calls[0].args.p_alliances;
    expect(saved).toContainEqual(
      expect.objectContaining({ id: endedNow.id, formed_phase_id: formedPhaseId, dissolved_phase_id: phaseResult.phaseId })
    );
    expect(saved).toContainEqual(
      expect.objectContaining({ id: endedEarlier.id, dissolved_phase_id: formedPhaseId })
    );
  });

  it.each([
    ["PT404", 404, "not_found"],
    ["PT409", 409, "conflict"],
    ["23514", 400, "unexpected"],
  ])("maps database error %s to %s %s", async (dbCode, status, code) => {
    const gameState = await startGame();
    const { admin } = fakeAdmin(status, { code: dbCode, message: "nope", details: null, hint: null });

    const save = advanceAndSavePhase(admin, { userId: "user-1", gameState });
    await expect(save).rejects.toBeInstanceOf(GameWriteError);
    await expect(save).rejects.toMatchObject({ code });
  });
});
