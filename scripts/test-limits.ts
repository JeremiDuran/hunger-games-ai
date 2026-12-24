/**
 * Live check of game limits, AI claims, database permissions and the account export against Supabase DEV. No LLM calls.
 * The two temporary accounts, their games and their usage records are always deleted afterwards.
 *
 * Usage: npx tsx scripts/test-limits.ts
 */

import assert from "node:assert/strict";
import { z } from "zod";
import { GAME_LIMITS, type GameLimits } from "../src/config/limits";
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
const otherPlayer = createDevVisitor();

const recordsSchema = z.object({
  sessions: z.array(z.object({ startedAt: z.string(), browser: z.string().nullable() })),
  usage: z.array(z.object({ kind: z.string() })),
});

function pass(label: string) {
  console.log(`  PASS  ${label}`);
}

const createGame = (userId: string, limits: GameLimits) =>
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
  });

const failsWith = (code: string) => (error: unknown) => error instanceof GameWriteError && error.code === code;

async function checkNewGames(userId: string) {
  const oneStored: GameLimits = { ...GAME_LIMITS, maxStored: 1 };
  const parallel = await Promise.allSettled([1, 2, 3].map(() => createGame(userId, oneStored)));
  const created = parallel.filter((result) => result.status === "fulfilled").map(({ value }) => value.gameId);
  assert.equal(created.length, 1);
  for (const result of parallel) if (result.status === "rejected") assert.ok(failsWith("storage_full")(result.reason));
  pass("simultaneous requests cannot pass the number of stored games");

  await admin.from("games").delete().eq("id", created[0]).throwOnError();
  await assert.rejects(createGame(userId, { ...GAME_LIMITS, maxDaily: 1 }), failsWith("limit_reached"));
  pass("deleted games still count for the daily limit");

  const { gameId } = await createGame(userId, GAME_LIMITS);
  await assert.rejects(checkGameLimits(admin, { userId, limits: oneStored }), failsWith("storage_full"));
  await checkGameLimits(admin, { userId, limits: GAME_LIMITS });
  const { error } = await admin.rpc("check_game_limits", { p_user_id: userId, p_limits: { max_daily: 5 } });
  assert.match(error?.message ?? "", /every limit/);
  pass("the limits can be checked before a game is made, and a missing limit is an error");
  return gameId;
}

async function checkAiClaims(userId: string, gameId: string) {
  const { data: phase } = await player.from("game_phases").select("id").eq("game_id", gameId).single().throwOnError();
  const [first, second, third, fourth] = await loadPhaseEvents(player, phase.id);
  const claim = async (
    eventId: string,
    limits: { hourly?: number; daily?: number; attempts?: number } = {},
    ownerId = userId
  ) => {
    const { data } = await admin
      .rpc("claim_ai_request", {
        p_user_id: ownerId,
        p_is_guest: false,
        p_event_id: eventId,
        p_user_hourly: limits.hourly ?? 100,
        p_user_daily: limits.daily ?? 100,
        p_guests_daily: 0,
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
      p_is_guest: false,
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
}

async function checkOtherPlayer(userId: string, foreignGameId: string) {
  const { gameId } = await createGame(userId, GAME_LIMITS);

  const { data: games } = await otherPlayer.from("games").select("id").throwOnError();
  assert.deepEqual(games, [{ id: gameId }], "an account must see only its own games");
  for (const table of ["tributes", "game_phases", "game_phase_events"] as const) {
    const { data } = await otherPlayer.from(table).select("game_id").in("game_id", [gameId, foreignGameId]).throwOnError();
    assert.ok(data.length > 0 && data.every((row) => row.game_id === gameId), `an account must see only its own ${table}`);
  }
  pass("an account sees its own game and nothing of another player");

  for (const title of [" padded ", "line\nbreak"]) {
    const { error } = await otherPlayer.from("games").update({ title }).eq("id", gameId);
    assert.equal(error?.code, "23514", JSON.stringify(title));
  }
  pass("the database refuses unusable titles");

  const before = Date.now();
  await otherPlayer.from("games").update({ deleted_at: "2020-01-01T00:00:00Z" }).eq("id", gameId).throwOnError();
  const { data } = await otherPlayer.from("games").select("deleted_at").eq("id", gameId).single().throwOnError();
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
  const userIds: string[] = [];

  try {
    const userId = await signInTestMember(admin, player);
    userIds.push(userId);
    const gameId = await checkNewGames(userId);
    await checkAiClaims(userId, gameId);
    await checkPermissions(userId, gameId);

    const otherId = await signInTestMember(admin, otherPlayer);
    userIds.push(otherId);
    await checkOtherPlayer(otherId, gameId);
  } finally {
    await Promise.all(userIds.map((userId) => deleteTestUser(admin, userId)));
    const [games, ledger, profiles] = await Promise.all([
      admin.from("games").select("id").in("user_id", userIds).throwOnError(),
      admin.from("usage_ledger").select("id").in("user_id", userIds).throwOnError(),
      admin.from("profiles").select("id").in("id", userIds).throwOnError(),
    ]);
    assert.deepEqual([games.data, ledger.data, profiles.data], [[], [], []], "nothing may remain");
    pass("temporary accounts, profiles, games and usage records removed");
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
