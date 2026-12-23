/**
 * Live check of game saves against Supabase DEV, using the same save code as the app.
 *
 * Plays the canonical 26-tribute benchmark to the end as a temporary guest user. No LLM calls.
 * The guest user and every game it owns are always deleted afterwards.
 *
 * Usage: npx tsx scripts/test-game-history.ts
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { CANON_74TH_TRIBUTES } from "../src/config/tribute-presets";
import { dbGameStateToEngine } from "../src/lib/engine/adapters";
import { advanceAndSavePhase, createAndSaveGame, GameWriteError, runPhase } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { Database } from "../src/types/database";
import type { ArenaSetupState, TributeData } from "../src/types/setup";

process.loadEnvFile(".env.local");

const DEV_PROJECT_REF = "nrnwjtwnqfxlzrgjpzaf";
const MAX_PHASES = 60;
// Whether a new mutt appears is random, so try a few games before giving up.
const MAX_GAMES = 4;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local`);
  return value;
}

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
if (!url.includes(DEV_PROJECT_REF)) throw new Error("This script may only run against the DEV project");

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, requireEnv("SUPABASE_SECRET_KEY"), options);
const player = createClient<Database>(url, requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), options);

const arena: ArenaSetupState = {
  simulationTitle: "Save Check Benchmark",
  arenaName: "The Floor is Lava Caldera",
  arenaDescription: "A volcanic crater with rivers of lava, ash storms and unstable basalt islands.",
  pacing: "cinematic",
  hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
};

const tributes: TributeData[] = [
  ...CANON_74TH_TRIBUTES,
  {
    id: "larry",
    name: "Larry the Evil Cat",
    district: 13,
    gender: "male",
    personality: "Chaotic feline predator with zero remorse.",
    physicalAspect: "Black fur, sulfur-yellow eyes, razor claws.",
    avatarUrl: null,
  },
  {
    id: "chair",
    name: "Sentient Plastic Chair",
    district: 13,
    gender: "non_binary",
    personality: "Stoic and impossible to intimidate.",
    physicalAspect: "White monobloc lawn chair, virtually indestructible.",
    avatarUrl: null,
  },
];

function pass(label: string) {
  console.log(`  PASS  ${label}`);
}

/** Reads the game as its owner, the way the app does. */
async function loadGame(gameId: string) {
  const [game, roster, alliances, phases] = await Promise.all([
    player.from("games").select("*").eq("id", gameId).single().throwOnError(),
    player.from("tributes").select("*").eq("game_id", gameId).throwOnError(),
    player.from("game_alliances").select("*").eq("game_id", gameId).throwOnError(),
    player.from("game_phases").select("*").eq("game_id", gameId).order("phase_order", { ascending: false }).throwOnError(),
  ]);
  return {
    game: game.data,
    roster: roster.data,
    phases: phases.data,
    state: () =>
      dbGameStateToEngine({
        gameRow: game.data,
        tributeRows: roster.data,
        allianceRows: alliances.data,
        latestPhaseRow: phases.data[0] ?? null,
        hasFeastOccurred: phases.data.some((phase) => phase.phase_type === "feast"),
      }),
  };
}

async function countEvents(gameId: string) {
  const { count } = await player
    .from("game_phase_events")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId)
    .throwOnError();
  return count;
}

async function playToTheEnd(userId: string, gameId: string) {
  for (let i = 0; i < MAX_PHASES; i++) {
    const { game, state } = await loadGame(gameId);
    if (game.status === "finished") return;
    const { nextGameState } = await advanceAndSavePhase(admin, { userId, gameState: state() });
    const { game: saved } = await loadGame(gameId);
    assert.equal(saved.phase_count, nextGameState.phaseOrder, "phase_count follows the engine");
    assert.equal(saved.current_day, nextGameState.currentDay, "current_day follows the engine");
    assert.equal(saved.current_phase_type, nextGameState.currentPhaseType, "phase type follows the engine");
    assert.equal(saved.status, nextGameState.status, "status follows the engine");
  }
  throw new Error(`Game did not finish within ${MAX_PHASES} phases`);
}

async function checkSaveSafety(userId: string, gameId: string) {
  const before = await loadGame(gameId);
  const eventsBefore = await countEvents(gameId);

  // The unknown tribute is only noticed after the phase and its events were inserted.
  const { dbArgs } = runPhase(before.state());
  const broken = await admin.rpc("commit_game_phase", {
    p_user_id: userId,
    p_game_id: gameId,
    ...dbArgs,
    p_tributes: [{ id: crypto.randomUUID(), status: "alive", kill_count: 0, inventory: [], stats: {} }],
  });
  assert.ok(broken.error, "a broken save must fail");
  const afterFailure = await loadGame(gameId);
  assert.deepEqual(afterFailure.game, before.game);
  assert.equal(afterFailure.phases.length, before.phases.length);
  assert.equal(await countEvents(gameId), eventsBefore);
  pass("a failure in the middle of a save leaves nothing behind");

  const attempts = await Promise.allSettled([
    advanceAndSavePhase(admin, { userId, gameState: before.state() }),
    advanceAndSavePhase(admin, { userId, gameState: before.state() }),
  ]);
  const rejected = attempts.filter((attempt) => attempt.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof GameWriteError && rejected[0].reason.code === "conflict");
  assert.equal((await loadGame(gameId)).phases.length, before.phases.length + 1);
  pass("two simultaneous advances save exactly one phase");

  const args = { p_user_id: userId, ...dbArgs };
  const commit = await player.rpc("commit_game_phase", { p_game_id: gameId, ...args });
  const create = await player.rpc("create_game", { p_game: {}, p_roster: [], ...args });
  assert.equal(commit.error?.code, "42501");
  assert.equal(create.error?.code, "42501");
  pass("a signed-in user cannot call the server-only functions");
}

async function checkFinishedGame(gameId: string) {
  const { game, roster, phases } = await loadGame(gameId);
  const alive = roster.filter((tribute) => tribute.status === "alive");
  const victors = roster.filter((tribute) => tribute.placement === 1);

  assert.equal(game.status, "finished");
  assert.ok(game.ended_at);
  assert.equal(roster.length, tributes.length);
  assert.equal(game.tribute_count, tributes.length);
  assert.equal(game.alive_count, alive.length);
  assert.equal(game.phase_count, phases.length);
  assert.deepEqual(
    phases.map((phase) => phase.phase_order).sort((a, b) => a - b),
    phases.map((_, index) => index + 1)
  );
  if (game.winner_id) assert.ok(victors.some((victor) => victor.id === game.winner_id));
  else assert.equal(victors.length, 0);

  const mutts = Array.isArray(game.runtime_npcs) ? game.runtime_npcs.length : 0;
  const outcome = victors.map((victor) => victor.name).join(" and ") || "nobody";
  console.log(`  Finished after ${phases.length} phases. Won by ${outcome}. New mutts: ${mutts}.`);
  return { mutts, settings: game.settings };
}

async function main() {
  const { data, error } = await player.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`Could not create the temporary guest: ${error?.message}`);
  const userId = data.user.id;

  try {
    let sawMutt = false;
    for (let round = 1; round <= MAX_GAMES && !sawMutt; round++) {
      console.log(`Game ${round}`);
      const { gameId } = await createAndSaveGame(admin, { userId, arena, rules: DEFAULT_RULES_STATE, tributes });
      const { settings } = (await loadGame(gameId)).game;
      if (round === 1) await checkSaveSafety(userId, gameId);

      await playToTheEnd(userId, gameId);
      const finished = await checkFinishedGame(gameId);
      assert.deepEqual(finished.settings, settings, "settings never change during play");
      sawMutt = finished.mutts > 0;
    }
    assert.ok(sawMutt, `No new mutt appeared in ${MAX_GAMES} games, so the main fix was not exercised`);
    pass("a game with new mutts is saved through to its finish");
  } finally {
    // Deleting the user cascades to its games and everything in them.
    const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
    if (cleanupError) throw new Error(`CLEANUP FAILED for guest ${userId}: ${cleanupError.message}`);
    const { count } = await admin
      .from("games")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .throwOnError();
    assert.equal(count, 0, "no test games may remain");
    pass("temporary guest and games removed");
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
