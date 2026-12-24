/**
 * Live check of game saves and database permissions against Supabase DEV, using the same save code as the app.
 *
 * Plays the canonical 26-tribute benchmark to the end as a temporary account. No LLM calls.
 * The account and every game it owns are always deleted afterwards.
 *
 * Usage: npx tsx scripts/test-game-history.ts
 */

import assert from "node:assert/strict";
import { GUEST_GAME_LIMITS } from "../src/config/limits";
import { advanceAndSavePhase, createAndSaveGame, GameWriteError, runPhase } from "../src/lib/persistence/game-writes";
import { loadEventNarrative, saveNarrative } from "../src/lib/persistence/narratives";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import { savedGameToSetupDraft } from "../src/lib/setup/from-saved-game";
import type { ArenaSetupState } from "../src/types/setup";
import {
  BENCHMARK_TRIBUTES,
  createDevAdmin,
  createDevVisitor,
  deleteTestUser,
  loadGame as loadGameWith,
  loadPhaseEvents,
  signInTestMember,
} from "./lib/dev-games";

const MAX_PHASES = 60;
// Whether a new mutt appears is random, so try a few games before giving up.
const MAX_GAMES = 4;

const admin = createDevAdmin();
const player = createDevVisitor();

/** Reads the game as its owner, the way the app does. */
const loadGame = (gameId: string) => loadGameWith(player, gameId);

const arena: ArenaSetupState = {
  simulationTitle: "Save Check Benchmark",
  arenaName: "The Floor is Lava Caldera",
  arenaDescription: "A volcanic crater with rivers of lava, ash storms and unstable basalt islands.",
  pacing: "cinematic",
  hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
};

function pass(label: string) {
  console.log(`  PASS  ${label}`);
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
    const { game, engineState } = await loadGame(gameId);
    if (game.status === "finished") return;
    const { nextGameState } = await advanceAndSavePhase(admin, { userId, gameState: engineState() });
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
  const { dbArgs } = runPhase(before.engineState());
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
    advanceAndSavePhase(admin, { userId, gameState: before.engineState() }),
    advanceAndSavePhase(admin, { userId, gameState: before.engineState() }),
  ]);
  const rejected = attempts.filter((attempt) => attempt.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof GameWriteError && rejected[0].reason.code === "conflict");
  assert.equal((await loadGame(gameId)).phases.length, before.phases.length + 1);
  pass("two simultaneous advances save exactly one phase");

  const args = { p_user_id: userId, ...dbArgs };
  const commit = await player.rpc("commit_game_phase", { p_game_id: gameId, ...args });
  const create = await player.rpc("create_game", { p_game: {}, p_roster: [], p_limits: {}, ...args });
  assert.equal(commit.error?.code, "42501");
  assert.equal(create.error?.code, "42501");
  pass("a signed-in user cannot call the server-only functions");
}

/** Every statement must be refused by the database, not just match no rows. */
async function checkLockdown(userId: string, gameId: string) {
  const { roster, phases } = await loadGame(gameId);
  const [event] = await loadPhaseEvents(player, phases[0].id);
  const newId = crypto.randomUUID();

  const attempts = {
    "finish a game": player.from("games").update({ status: "finished" }).eq("id", gameId),
    "create a game": player.from("games").insert({
      user_id: userId,
      title: "Forged",
      arena_name: "Forged",
      arena_description: "",
      tribute_count: 24,
    }),
    "revive a tribute": player.from("tributes").update({ status: "alive" }).eq("id", roster[0].id),
    "delete a tribute": player.from("tributes").delete().eq("id", roster[0].id),
    "change a phase": player.from("game_phases").update({ day_number: 9 }).eq("id", phases[0].id),
    "write a narrative": player.from("game_phase_events").update({ narrative_text: "Forged" }).eq("id", event.id),
    "add a pact": player.from("game_alliances").insert({
      id: newId,
      game_id: gameId,
      tribute_ids: [roster[0].id, roster[1].id],
    }),
  };
  for (const [action, attempt] of Object.entries(attempts)) {
    const { error } = await attempt;
    assert.equal(error?.code, "42501", `a player must not be able to ${action}`);
  }
  pass("a player cannot change outcomes, rosters, phases, narratives or pacts");

  const title = "Renamed by its owner";
  await player.from("games").update({ title, is_favorite: true }).eq("id", gameId).throwOnError();
  const { game } = await loadGame(gameId);
  assert.equal(game.title, title);
  assert.equal(game.is_favorite, true);
  pass("a player can rename and favourite their game");

  const stranger = createDevVisitor();
  const { data, error } = await stranger.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`Could not create the second guest: ${error?.message}`);
  try {
    const seen = await stranger.from("games").select("id").eq("id", gameId).throwOnError();
    const seenEvents = await stranger.from("game_phase_events").select("id").eq("game_id", gameId).throwOnError();
    const renamed = await stranger.from("games").update({ title: "Stolen" }).eq("id", gameId).select("id").throwOnError();
    assert.deepEqual([seen.data, seenEvents.data, renamed.data], [[], [], []]);
    const { gameId: copyId } = await createAndSaveGame(admin, {
      userId: data.user.id,
      arena,
      rules: DEFAULT_RULES_STATE,
      tributes: BENCHMARK_TRIBUTES,
      rematchOf: gameId,
      limits: GUEST_GAME_LIMITS,
    });
    assert.equal((await loadGameWith(stranger, copyId)).game.rematch_of, null);
    pass("another user can neither see nor rename the game, nor link a rematch to it");

    const ownRenamed = await stranger.from("games").update({ title: "Guest title" }).eq("id", copyId).select("id").throwOnError();
    assert.deepEqual(ownRenamed.data, []);
    const preset = { user_id: data.user.id, kind: "arena", name: "Guest preset", payload: {} };
    assert.equal((await stranger.from("user_presets").insert(preset)).error?.code, "42501");
    pass("a guest can neither rename games nor save presets");
  } finally {
    await deleteTestUser(admin, data.user.id);
  }

  const ref = { gameId, eventId: event.id };
  await saveNarrative(admin, ref, { text: "First text.", model: "test" });
  await saveNarrative(admin, ref, { text: "Second text.", model: "test" });
  const [saved] = await loadPhaseEvents(player, phases[0].id);
  assert.equal(saved.narrative_text, "First text.");
  pass("the server saves a narrative once and never overwrites it");
}

/** A trashed game cannot be played or narrated until it is restored. */
async function checkTrashedGameIsClosed(userId: string, gameId: string) {
  const { phases, engineState } = await loadGame(gameId);
  const [event] = await loadPhaseEvents(player, phases[0].id);
  const ref = { gameId, eventId: event.id };

  await player.from("games").update({ deleted_at: new Date().toISOString() }).eq("id", gameId).throwOnError();
  assert.equal(await loadEventNarrative(player, ref), null);
  await assert.rejects(
    advanceAndSavePhase(admin, { userId, gameState: engineState() }),
    (error) => error instanceof GameWriteError && error.code === "not_found"
  );

  await player.from("games").update({ deleted_at: null }).eq("id", gameId).throwOnError();
  assert.ok(await loadEventNarrative(player, ref));
  pass("a trashed game cannot be played or narrated until it is restored");
}

/** Runs the same clean-up as the daily job. */
async function checkPurge(userId: string) {
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data: created } = await admin
    .from("games")
    .insert(
      [null, daysAgo(29), daysAgo(31)].map((deleted_at) => ({
        user_id: userId,
        title: "Purge check",
        arena_name: "Purge Arena",
        arena_description: "Rows that only exist to be purged.",
        tribute_count: 24,
        deleted_at,
      }))
    )
    .select("id, deleted_at")
    .throwOnError();

  const attempt = await player.rpc("purge_trashed_games");
  assert.equal(attempt.error?.code, "42501");

  await admin.rpc("purge_trashed_games").throwOnError();
  const { data: left } = await admin
    .from("games")
    .select("id")
    .in("id", created.map((game) => game.id))
    .throwOnError();
  const expected = created.filter((game) => !game.deleted_at || Date.parse(game.deleted_at) > Date.parse(daysAgo(30)));
  assert.equal(expected.length, 2);
  assert.deepEqual(left.map((game) => game.id).sort(), expected.map((game) => game.id).sort());
  pass("the clean-up deletes only games trashed over 30 days ago, and players cannot run it");
}

/** Sets up a finished game again from its saved rows, the way the setup page does. */
async function createRematch(userId: string, gameId: string) {
  const { game, roster } = await loadGame(gameId);
  const draft = savedGameToSetupDraft(game, roster);
  assert.ok(draft);
  assert.deepEqual(draft.rules, DEFAULT_RULES_STATE, "mutts invented during play are left out");
  assert.deepEqual(
    draft.tributes.tributes.map((tribute) => tribute.name).sort(),
    BENCHMARK_TRIBUTES.map((tribute) => tribute.name).sort()
  );

  const { gameId: rematchId } = await createAndSaveGame(admin, {
    userId,
    arena: draft.arena,
    rules: draft.rules,
    tributes: draft.tributes.tributes,
    rematchOf: gameId,
    limits: null,
  });
  const { data: listed } = await player.rpc("list_game_archive").throwOnError();
  assert.equal(listed.find((row) => row.id === rematchId)?.rematch_title, game.title);
  pass("a rematch copies the setup and links to its original");
  return rematchId;
}

/** The admin client skips Row Level Security, but not the constraints and the trigger. */
async function checkPresetRules(userId: string) {
  const preset = (name: string) => ({ user_id: userId, kind: "arena", name, payload: {} });

  const saved = await player.from("user_presets").insert(preset("Saved by the player"));
  assert.equal(saved.error, null);
  await player.from("user_presets").delete().eq("user_id", userId).throwOnError();

  await admin.from("user_presets").insert(preset("Lava")).throwOnError();
  assert.equal((await admin.from("user_presets").insert(preset("LAVA"))).error?.code, "23505");
  const large = await admin.from("user_presets").insert({ ...preset("Large"), payload: { text: "x".repeat(140_000) } });
  assert.equal(large.error?.code, "23514");

  await admin.from("user_presets").insert(Array.from({ length: 49 }, (_, i) => preset(`Preset ${i}`))).throwOnError();
  assert.equal((await admin.from("user_presets").insert(preset("One too many"))).error?.code, "PT409");
  pass("an account can save presets; names are unique, size and number are limited");
}

/** Only a game that is already in the trash can be deleted for good. */
async function checkPermanentDelete(gameId: string) {
  const early = await player.from("games").delete().eq("id", gameId).select("id").throwOnError();
  assert.deepEqual(early.data, []);

  await player.from("games").update({ deleted_at: new Date().toISOString() }).eq("id", gameId).throwOnError();
  const late = await player.from("games").delete().eq("id", gameId).select("id").throwOnError();
  assert.equal(late.data.length, 1);

  const { count } = await admin
    .from("game_phase_events")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId)
    .throwOnError();
  assert.equal(count, 0);
  pass("a player can delete only a trashed game, with everything in it");
}

/** Pages of the archive list, in both directions, over games that share the same last-played time. */
async function checkArchivePaging(userId: string) {
  const label = "Paging 100%";
  const sharedTime = "2026-01-01T00:00:00.123456+00:00";
  const { data: created } = await admin
    .from("games")
    .insert(
      Array.from({ length: 7 }, (_, index) => ({
        user_id: userId,
        title: `${label} ${index}`,
        arena_name: "Paging Arena",
        arena_description: "Rows that only exist to be listed.",
        tribute_count: 24,
        status: "in_progress" as const,
        last_played_at: index < 4 ? sharedTime : `2026-01-0${index}T00:00:00+00:00`,
      }))
    )
    .select("id")
    .throwOnError();
  const createdIds = created.map((game) => game.id);

  const listAll = async (newestFirst: boolean, limit: number) => {
    const ids: string[] = [];
    let cursor: { p_cursor_played_at: string; p_cursor_id: string } | undefined;
    for (let page = 0; page <= createdIds.length; page++) {
      const { data } = await player
        .rpc("list_game_archive", { p_search: "100%", p_newest_first: newestFirst, p_limit: limit, ...cursor })
        .throwOnError();
      ids.push(...data.map((game) => game.id));
      const last = data.at(-1);
      if (!last || data.length < limit) return ids;
      cursor = { p_cursor_played_at: last.last_played_at, p_cursor_id: last.id };
    }
    throw new Error("The archive list never ends");
  };

  const newest = await listAll(true, 2);
  assert.deepEqual([...newest].sort(), [...createdIds].sort(), "every game appears exactly once");
  assert.deepEqual(newest, await listAll(true, 51), "small pages give the same order as one big page");
  assert.deepEqual(await listAll(false, 2), [...newest].reverse(), "oldest first is the exact reverse");

  const { data: wildcard } = await player.rpc("list_game_archive", { p_search: "Paging%0" }).throwOnError();
  assert.deepEqual(wildcard, [], "a % in a search is not a wildcard");
  pass("paging has no gaps or repeats, and searches are literal");
}

async function checkFinishedGame(gameId: string) {
  const { game, roster, phases } = await loadGame(gameId);
  const alive = roster.filter((tribute) => tribute.status === "alive");
  const victors = roster.filter((tribute) => tribute.placement === 1);

  assert.equal(game.status, "finished");
  assert.ok(game.ended_at);
  assert.equal(roster.length, BENCHMARK_TRIBUTES.length);
  assert.equal(game.tribute_count, BENCHMARK_TRIBUTES.length);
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
  const userId = await signInTestMember(admin, player);

  try {
    await checkArchivePaging(userId);
    await checkPurge(userId);
    await checkPresetRules(userId);

    let sawMutt = false;
    for (let round = 1; round <= MAX_GAMES && !sawMutt; round++) {
      console.log(`Game ${round}`);
      const { gameId } = await createAndSaveGame(admin, {
        userId,
        arena,
        rules: DEFAULT_RULES_STATE,
        tributes: BENCHMARK_TRIBUTES,
        limits: null,
      });
      const { settings } = (await loadGame(gameId)).game;
      if (round === 1) {
        await checkSaveSafety(userId, gameId);
        await checkLockdown(userId, gameId);
        await checkTrashedGameIsClosed(userId, gameId);
      }

      await playToTheEnd(userId, gameId);
      const finished = await checkFinishedGame(gameId);
      assert.deepEqual(finished.settings, settings, "settings never change during play");
      sawMutt = finished.mutts > 0;
      if (round === 1) {
        const rematchId = await createRematch(userId, gameId);
        await checkPermanentDelete(gameId);
        assert.equal((await loadGame(rematchId)).game.rematch_of, null, "a rematch outlives its original");
      }
    }
    assert.ok(sawMutt, `No new mutt appeared in ${MAX_GAMES} games, so the main fix was not exercised`);
    pass("a game with new mutts is saved through to its finish");
  } finally {
    // Deleting the user cascades to its games and everything in them.
    await deleteTestUser(admin, userId);
    const { count } = await admin
      .from("games")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .throwOnError();
    assert.equal(count, 0, "no test games may remain");
    pass("temporary account and games removed");
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
