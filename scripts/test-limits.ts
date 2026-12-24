/**
 * Live check of game limits, AI claims, database permissions and the account export against Supabase DEV. No LLM calls.
 * The temporary guest and account, their games and their usage records are always deleted afterwards.
 *
 * Usage: npx tsx scripts/test-limits.ts
 */

import assert from "node:assert/strict";
import { z } from "zod";
import { ACCOUNT_GAME_LIMITS, GUEST_GAME_LIMITS, type GameLimits } from "../src/config/limits";
import { checkGameLimits, createAndSaveGame, GameWriteError } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import {
  BENCHMARK_TRIBUTES,
  createDevAdmin,
  createDevVisitor,
  deleteTestUser,
  loadPhaseEvents,
  signInTestMember,
} from "./lib/dev-games";

const admin = createDevAdmin();
const player = createDevVisitor();
const member = createDevVisitor();

const recordsSchema = z.object({
  sessions: z.array(z.object({ startedAt: z.string(), browser: z.string().nullable() })),
  usage: z.array(z.object({ kind: z.string() })),
});

function pass(label: string) {
  console.log(`  PASS  ${label}`);
}

const createGame = (userId: string, limits: GameLimits, replaceUnfinished = false) =>
  createAndSaveGame(admin, {
    userId,
    arena: {
      simulationTitle: "Limits Check",
      arenaName: "The Floor is Lava Caldera",
      arenaDescription: "A volcanic crater with rivers of lava, ash storms and unstable basalt islands.",
      pacing: "cinematic",
      hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
    },
    rules: DEFAULT_RULES_STATE,
    tributes: BENCHMARK_TRIBUTES,
    limits,
    replaceUnfinished,
  });

const failsWith = (code: string) => (error: unknown) => error instanceof GameWriteError && error.code === code;

async function listGames() {
  const { data } = await player.from("games").select("id").throwOnError();
  return data.map((game) => game.id);
}

async function checkNewGames(userId: string) {
  const parallel = await Promise.allSettled([1, 2, 3].map(() => createGame(userId, GUEST_GAME_LIMITS)));
  assert.equal(parallel.filter((result) => result.status === "fulfilled").length, 1);
  for (const result of parallel) if (result.status === "rejected") assert.ok(failsWith("active_game")(result.reason));
  pass("of three simultaneous guest games exactly one is created");

  const [oldId] = await listGames();
  const { gameId: newId } = await createGame(userId, GUEST_GAME_LIMITS, true);
  assert.deepEqual(await listGames(), [newId]);
  assert.notEqual(newId, oldId);
  pass("replacing deletes the unfinished game and creates the new one");

  // Two games were created so far, and one of them is already deleted.
  await assert.rejects(
    createGame(userId, { ...GUEST_GAME_LIMITS, maxDaily: 2 }, true),
    failsWith("limit_reached")
  );
  assert.deepEqual(await listGames(), [newId], "a refused request deletes nothing");
  pass("deleted games still count for the daily limit");

  const oneStored: GameLimits = { maxDaily: 100, maxStored: 1, maxUnfinished: null };
  await assert.rejects(createGame(userId, oneStored), failsWith("storage_full"));
  pass("the number of stored games is limited");

  await assert.rejects(
    checkGameLimits(admin, { userId, limits: GUEST_GAME_LIMITS, replaceUnfinished: false }),
    failsWith("active_game")
  );
  await assert.rejects(
    checkGameLimits(admin, { userId, limits: oneStored, replaceUnfinished: false }),
    failsWith("storage_full")
  );
  // The unfinished game makes room, because it is the one that will be replaced.
  await checkGameLimits(admin, { userId, limits: oneStored, replaceUnfinished: true });
  const { error } = await admin.rpc("check_game_limits", { p_user_id: userId, p_limits: { max_daily: 5 } });
  assert.match(error?.message ?? "", /every limit/);
  pass("the limits can be checked before a game is made, and a missing limit is an error");
  return newId;
}

async function checkAiClaims(userId: string, gameId: string) {
  const { data: phase } = await player.from("game_phases").select("id").eq("game_id", gameId).single().throwOnError();
  const [first, second, third, fourth] = await loadPhaseEvents(player, phase.id);
  const claim = async (
    eventId: string,
    limits: { hourly?: number; daily?: number; guests?: number; attempts?: number } = {},
    ownerId = userId
  ) => {
    const { data } = await admin
      .rpc("claim_ai_request", {
        p_user_id: ownerId,
        p_is_guest: true,
        p_event_id: eventId,
        p_user_hourly: limits.hourly ?? 100,
        p_user_daily: limits.daily ?? 100,
        p_guests_daily: limits.guests ?? 100_000,
        p_app_daily: 100_000,
        p_event_attempts: limits.attempts ?? 3,
      })
      .single()
      .throwOnError();
    return data;
  };
  const finish = (claimId: number) =>
    admin.from("usage_ledger").update({ finished_at: new Date().toISOString(), outcome: "failed" }).eq("id", claimId).throwOnError();

  const claims = await Promise.all([1, 2, 3, 4].map(() => claim(first.id)));
  const granted = claims.filter(({ status }) => status === "granted");
  assert.equal(granted.length, 1);
  assert.equal(claims.filter(({ status }) => status === "busy").length, 3);
  pass("of four simultaneous requests for one event exactly one may call the AI");

  await finish(granted[0].claim_id);
  assert.equal((await claim(first.id, { attempts: 1 })).status, "limited");
  pass("an event can only be tried a fixed number of times");

  const spread = await Promise.all([second, third].map((event) => claim(event.id, { hourly: 2 })));
  assert.deepEqual(spread.map(({ status }) => status).sort(), ["granted", "limited"]);
  assert.equal((await claim(fourth.id, { daily: 2 })).status, "limited");
  pass("simultaneous requests cannot pass the hourly or daily limit of a player");

  // Other guests may be playing on DEV, so only a limit of zero is certain to be reached.
  assert.equal((await claim(fourth.id, { guests: 0 })).status, "limited");
  pass("all guests together have their own limit");

  await assert.rejects(claim(fourth.id, {}, crypto.randomUUID()), /Event not found/);
  await assert.rejects(claim(fourth.id, { hourly: NaN }), /Only p_event_id may be null/);
  pass("a claim needs an event of that player and every limit");

  await admin.from("game_phase_events").update({ narrative_text: "Saved." }).eq("id", first.id).throwOnError();
  assert.equal((await claim(first.id)).status, "saved");
  pass("an event with a saved text needs no request");
}

async function checkPermissions(userId: string, gameId: string) {
  const attempts = {
    "read the ledger": player.from("usage_ledger").select("id"),
    "claim an AI request": player.rpc("claim_ai_request", {
      p_user_id: userId,
      p_is_guest: true,
      p_event_id: gameId,
      p_user_hourly: 1,
      p_user_daily: 1,
      p_guests_daily: 1,
      p_app_daily: 1,
      p_event_attempts: 1,
    }),
    "purge guests": player.rpc("purge_inactive_guests"),
    "purge the ledger": player.rpc("purge_usage_ledger"),
    "purge sessions": player.rpc("purge_expired_sessions"),
    "read the sign-in records": player.rpc("get_account_records", { p_user_id: userId }),
    "claim an export": player.rpc("claim_account_export", { p_user_id: userId, p_daily: 1 }),
    "check the limits of a player": player.rpc("check_game_limits", { p_user_id: userId, p_limits: {} }),
    "change their role": player.from("profiles").update({ role: "admin" }).eq("id", userId),
    "change their tokens": player.from("profiles").update({ tokens_balance: 999 }).eq("id", userId),
  };
  for (const [action, attempt] of Object.entries(attempts)) {
    const { error } = await attempt;
    assert.equal(error?.code, "42501", `a player must not be able to ${action}`);
  }
  pass("players cannot use the ledger, the clean-ups, or change their role and tokens");

  for (const username of ["ab", " padded ", "x".repeat(31), "line\nbreak"]) {
    const { error } = await player.from("profiles").update({ username }).eq("id", userId);
    assert.equal(error?.code, "23514", JSON.stringify(username));
  }
  pass("the database refuses unusable usernames");

  const trashed = await player
    .from("games")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", gameId)
    .select("id")
    .throwOnError();
  assert.deepEqual(trashed.data, [], "a guest must not be able to trash a game");
  pass("guests cannot trash games to get around their limit");
}

async function checkMember(userId: string, guestGameId: string) {
  const { gameId } = await createGame(userId, ACCOUNT_GAME_LIMITS);

  const { data: games } = await member.from("games").select("id").throwOnError();
  assert.deepEqual(games, [{ id: gameId }], "an account must see only its own games");
  for (const table of ["tributes", "game_phases", "game_phase_events"] as const) {
    const { data } = await member.from(table).select("game_id").in("game_id", [gameId, guestGameId]).throwOnError();
    assert.ok(data.length > 0 && data.every((row) => row.game_id === gameId), `an account must see only its own ${table}`);
  }
  pass("an account sees its own game and nothing of another player");

  for (const title of [" padded ", "line\nbreak"]) {
    const { error } = await member.from("games").update({ title }).eq("id", gameId);
    assert.equal(error?.code, "23514", JSON.stringify(title));
  }
  pass("the database refuses unusable titles");

  const before = Date.now();
  await member.from("games").update({ deleted_at: "2020-01-01T00:00:00Z" }).eq("id", gameId).throwOnError();
  const { data } = await member.from("games").select("deleted_at").eq("id", gameId).single().throwOnError();
  assert.ok(data.deleted_at && Math.abs(Date.parse(data.deleted_at) - before) < 60_000);
  pass("the database sets the date a game was trashed, whatever the player sends");

  const claims = await Promise.all(
    [1, 2, 3].map(() => admin.rpc("claim_account_export", { p_user_id: userId, p_daily: 2 }).throwOnError())
  );
  assert.equal(claims.filter(({ data }) => data).length, 2);
  pass("simultaneous exports cannot pass the daily limit");

  const records = recordsSchema.parse(
    (await admin.rpc("get_account_records", { p_user_id: userId }).throwOnError()).data
  );
  assert.equal(records.sessions.length, 1);
  assert.deepEqual(records.usage.map(({ kind }) => kind).sort(), ["export", "export", "game"]);
  pass("the export has the sign-in and usage records of this account only");
}

async function main() {
  const { data, error } = await player.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`Could not create the temporary guest: ${error?.message}`);
  const userIds = [data.user.id];

  try {
    const [guestId] = userIds;
    const gameId = await checkNewGames(guestId);
    await checkAiClaims(guestId, gameId);
    await checkPermissions(guestId, gameId);

    const memberId = await signInTestMember(admin, member);
    userIds.push(memberId);
    await checkMember(memberId, gameId);
  } finally {
    await Promise.all(userIds.map((userId) => deleteTestUser(admin, userId)));
    const [games, ledger, profiles] = await Promise.all([
      admin.from("games").select("id").in("user_id", userIds).throwOnError(),
      admin.from("usage_ledger").select("id").in("user_id", userIds).throwOnError(),
      admin.from("profiles").select("id").in("id", userIds).throwOnError(),
    ]);
    assert.deepEqual([games.data, ledger.data, profiles.data], [[], [], []], "nothing may remain");
    pass("temporary guest and account, profiles, games and usage records removed");
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
