/**
 * Live check of game limits, AI claims, credits, database permissions and the account export against Supabase DEV.
 * No LLM calls. The temporary accounts, their games and their usage records are always deleted afterwards.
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
const payingPlayer = createDevVisitor();

/** Marks what this script adds to the daily totals, which have no user to clean them up by. */
const TEST_MODEL = `test-limits/${crypto.randomUUID()}`;
const FAILED_COST_USD = 0.0005;
let failedRequests = 0;

const recordsSchema = z.object({
  sessions: z.array(z.object({ startedAt: z.string(), browser: z.string().nullable() })),
  usage: z.array(z.object({ kind: z.string() })),
  credits: z.object({ plan_id: z.string(), monthly_balance: z.number(), extra_balance: z.number() }),
  extraCredits: z.array(z.object({ credits: z.number(), reference: z.string() })),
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

interface ClaimOptions {
  credits?: number;
  hourly?: number;
  attempts?: number;
  budgetUsd?: number;
}

async function claim(userId: string, eventId: string, options: ClaimOptions = {}) {
  const { data } = await admin
    .rpc("claim_ai_request", {
      p_user_id: userId,
      p_event_id: eventId,
      p_credits: options.credits ?? 1,
      p_user_hourly: options.hourly ?? 100,
      p_event_attempts: options.attempts ?? 100,
      p_app_daily_usd: options.budgetUsd ?? 1000,
    })
    .single()
    .throwOnError();
  return data;
}

/** Without a text the request counts as failed. Returns the credits charged. */
async function finish(claimId: number, text?: string) {
  const usage = { model: TEST_MODEL, input_tokens: 600, output_tokens: 80, cost_usd: 0.00005 };
  const { data } = await admin
    .rpc("finish_ai_request", {
      p_claim_id: claimId,
      p_usage: text ? usage : { cost_usd: FAILED_COST_USD },
      p_text: (text ?? null) as string, // Generated types cannot express nullable function arguments.
    })
    .throwOnError();
  if (!text) failedRequests++;
  return data;
}

async function removeDailyTotals() {
  await admin.from("ai_daily_usage").delete().eq("model", TEST_MODEL).throwOnError();
  if (failedRequests === 0) return;
  // Failed requests have no model, so they share one row with the real ones of the day.
  const { data } = await admin
    .from("ai_daily_usage")
    .select("day, failed, cost_usd")
    .eq("model", "unknown")
    .order("day", { ascending: false })
    .limit(1)
    .single()
    .throwOnError();
  const row = admin.from("ai_daily_usage");
  const change =
    data.failed === failedRequests
      ? row.delete()
      : row.update({
          failed: data.failed - failedRequests,
          cost_usd: data.cost_usd - failedRequests * FAILED_COST_USD,
        });
  await change.eq("model", "unknown").eq("day", data.day).throwOnError();
}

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

  const claims = await Promise.all([1, 2, 3, 4].map(() => claim(userId, first.id)));
  const granted = claims.filter(({ status }) => status === "granted");
  assert.equal(granted.length, 1);
  assert.equal(claims.filter(({ status }) => status === "busy").length, 3);
  pass("of four simultaneous requests for one event exactly one may call the AI");

  await finish(granted[0].claim_id);
  assert.equal((await claim(userId, first.id, { attempts: 1 })).status, "limited");
  pass("an event can only be tried a fixed number of times");

  const spread = await Promise.all([second, third].map((event) => claim(userId, event.id, { hourly: 2 })));
  assert.deepEqual(spread.map(({ status }) => status).sort(), ["granted", "limited"]);
  assert.equal((await claim(userId, fourth.id, { budgetUsd: 0 })).status, "limited");
  pass("simultaneous requests cannot pass the hourly limit, and nobody can pass the daily budget of the app");

  await assert.rejects(claim(crypto.randomUUID(), fourth.id), /Credit account not found/);
  await assert.rejects(claim(userId, crypto.randomUUID()), /Event not found/);
  await assert.rejects(claim(userId, fourth.id, { hourly: NaN }), /Only p_event_id may be null/);
  pass("a claim needs an event of that player and every limit");

  await admin.from("game_phase_events").update({ narrative_text: "Saved." }).eq("id", first.id).throwOnError();
  assert.equal((await claim(userId, first.id)).status, "saved");
  pass("an event with a saved text needs no request");
}

async function checkCredits(userId: string) {
  const readCredits = async () => (await payingPlayer.rpc("get_my_credits").single().throwOnError()).data;
  const setAccount = (values: { monthly_balance?: number; extra_balance?: number; monthly_period?: string }) =>
    admin.from("credit_accounts").update(values).eq("user_id", userId).throwOnError();
  const balances = async () => {
    const { monthly, extra } = await readCredits();
    return { monthly, extra };
  };

  const fresh = await readCredits();
  assert.deepEqual([fresh.monthly, fresh.extra, fresh.monthly_allowance], [100, 0, 100]);
  assert.match(fresh.renews_on, /^\d{4}-\d{2}-01$/);
  assert.ok(Date.parse(fresh.renews_on) > Date.now());
  pass("a new account has the monthly credits of the free plan");

  const { gameId, phaseResult } = await createGame(userId, GAME_LIMITS);
  const [a, b, c, d, e] = await loadPhaseEvents(payingPlayer, phaseResult.phaseId);
  assert.ok(e, "the opening phase has at least five events");

  // Any claim moves the account to the current month first.
  const warmUp = await claim(userId, a.id);
  assert.equal(warmUp.credits_left, 99);
  assert.equal(await finish(warmUp.claim_id), 0);
  assert.deepEqual(await balances(), { monthly: 100, extra: 0 });
  const { data: failure } = await admin
    .from("usage_ledger")
    .select("credits, cost_usd, outcome")
    .eq("id", warmUp.claim_id)
    .single()
    .throwOnError();
  assert.deepEqual([failure.credits, failure.cost_usd, failure.outcome], [0, FAILED_COST_USD, "failed"]);
  pass("a failed request costs the player nothing, but counts for the daily budget");

  await setAccount({ monthly_balance: 1 });
  const parallel = await Promise.all([a, b, c].map((event) => claim(userId, event.id)));
  const granted = parallel.filter(({ status }) => status === "granted");
  assert.equal(granted.length, 1);
  assert.equal(granted[0].credits_left, 0);
  assert.equal(parallel.filter(({ status }) => status === "no_credits").length, 2);
  pass("simultaneous requests cannot use the last credit twice");

  const charged = await Promise.all([1, 2, 3].map(() => finish(granted[0].claim_id, "The first text.")));
  assert.deepEqual(charged.sort(), [0, 0, 1]);
  assert.deepEqual(await balances(), { monthly: 0, extra: 0 });
  const { data: record } = await admin
    .from("usage_ledger")
    .select("event_id, credits, cost_usd, outcome")
    .eq("id", granted[0].claim_id)
    .single()
    .throwOnError();
  assert.deepEqual([record.credits, record.cost_usd, record.outcome], [1, 0.00005, "saved"]);
  const saved = (await loadPhaseEvents(payingPlayer, phaseResult.phaseId)).filter((event) => event.narrative_text);
  assert.deepEqual(saved.map((event) => [event.id, event.narrative_text]), [[record.event_id, "The first text."]]);
  pass("a saved text is charged once, however often the server reports it");

  const reference = `test:${crypto.randomUUID()}`;
  const grants = await Promise.all(
    [1, 2, 3].map(() =>
      admin.rpc("grant_credits", { p_user_id: userId, p_credits: 5, p_reference: reference }).throwOnError()
    )
  );
  assert.equal(grants.filter(({ data }) => data).length, 1);
  assert.deepEqual(await balances(), { monthly: 0, extra: 5 });
  pass("the same gift or payment cannot add credits twice");

  await setAccount({ monthly_balance: 1 });
  const mixed = await claim(userId, d.id, { credits: 2 });
  assert.equal(await finish(mixed.claim_id, "Paid from both balances."), 2);
  assert.deepEqual(await balances(), { monthly: 0, extra: 4 });
  pass("monthly credits are used before extra credits");

  const lost = await claim(userId, e.id, { credits: 4 });
  assert.equal(lost.status, "granted");
  const [waiting] = [a, b, c].filter(({ id }) => id !== record.event_id);
  assert.equal((await claim(userId, waiting.id)).status, "no_credits");
  const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000).toISOString();
  await admin.from("usage_ledger").update({ created_at: threeMinutesAgo }).eq("id", lost.claim_id).throwOnError();
  const overtaken = await claim(userId, waiting.id);
  assert.equal(overtaken.status, "granted");
  pass("the credits of a request that never reports back are free again after two minutes");

  await admin.from("game_phase_events").update({ narrative_text: "Faster." }).eq("id", waiting.id).throwOnError();
  assert.equal(await finish(overtaken.claim_id, "Too late."), 0);
  assert.deepEqual(await balances(), { monthly: 0, extra: 4 });
  pass("a text that arrives after another one is neither saved nor charged");

  await setAccount({ monthly_balance: 3, monthly_period: "2026-01-01" });
  assert.deepEqual(await balances(), { monthly: 100, extra: 4 });
  const nextMonth = await claim(userId, e.id);
  assert.equal(nextMonth.credits_left, 103);
  assert.equal(await finish(nextMonth.claim_id, "A new month."), 1);
  assert.deepEqual(await balances(), { monthly: 99, extra: 4 });
  pass("a new month fills the monthly credits up without adding the old ones, and keeps the extra credits");

  const { data: accounts } = await payingPlayer.from("credit_accounts").select("user_id").throwOnError();
  assert.deepEqual(accounts, [{ user_id: userId }]);
  pass("a player sees only their own credits");

  const records = recordsSchema.parse((await admin.rpc("get_account_records", { p_user_id: userId }).throwOnError()).data);
  assert.deepEqual(records.credits, { plan_id: "free", monthly_balance: 99, extra_balance: 4 });
  assert.deepEqual(records.extraCredits, [{ credits: 5, reference }]);
  pass("the export has the credits of the account");

  await admin.from("games").delete().eq("id", gameId).throwOnError();
}

async function checkPermissions(userId: string, gameId: string) {
  const attempts = {
    "read the ledger": player.from("usage_ledger").select("id"),
    "claim an AI request": player.rpc("claim_ai_request", {
      p_user_id: userId,
      p_event_id: gameId,
      p_credits: 0,
      p_user_hourly: 1,
      p_event_attempts: 1,
      p_app_daily_usd: 1,
    }),
    "finish an AI request": player.rpc("finish_ai_request", { p_claim_id: 1, p_usage: {}, p_text: "" }),
    "read the daily costs": player.from("ai_daily_usage").select("day"),
    "read the gifts and payments": player.from("credit_grants").select("id"),
    "give themselves credits": player.rpc("grant_credits", { p_user_id: userId, p_credits: 999, p_reference: "x" }),
    "lock an account": player.rpc("lock_credit_account", { p_user_id: userId }),
    "change a plan": player.from("credit_plans").update({ monthly_credits: 999 }).eq("id", "free"),
    "purge the ledger": player.rpc("purge_usage_ledger"),
    "purge sessions": player.rpc("purge_expired_sessions"),
    "read the sign-in records": player.rpc("get_account_records", { p_user_id: userId }),
    "claim an export": player.rpc("claim_account_export", { p_user_id: userId, p_daily: 1 }),
    "check the limits of a player": player.rpc("check_game_limits", { p_user_id: userId, p_limits: {} }),
    "change their role": player.from("profiles").update({ role: "admin" }).eq("id", userId),
    "change their credits": player.from("credit_accounts").update({ extra_balance: 999 }).eq("user_id", userId),
  };
  for (const [action, attempt] of Object.entries(attempts)) {
    const { error } = await attempt;
    assert.equal(error?.code, "42501", `a player must not be able to ${action}`);
  }
  pass("players cannot use the ledger, the clean-ups, or change their role and credits");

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

    const payingId = await signInTestMember(admin, payingPlayer);
    userIds.push(payingId);
    await checkCredits(payingId);
  } finally {
    // Each clean-up runs even when another one fails.
    const cleanUps = await Promise.allSettled([
      ...userIds.map((userId) => deleteTestUser(admin, userId)),
      removeDailyTotals(),
    ]);
    const failures = cleanUps.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
    if (failures.length > 0) throw new AggregateError(failures, "Not everything was cleaned up");
    const [games, ledger, profiles, accounts, grants, totals] = await Promise.all([
      admin.from("games").select("id").in("user_id", userIds).throwOnError(),
      admin.from("usage_ledger").select("id").in("user_id", userIds).throwOnError(),
      admin.from("profiles").select("id").in("id", userIds).throwOnError(),
      admin.from("credit_accounts").select("user_id").in("user_id", userIds).throwOnError(),
      admin.from("credit_grants").select("id").in("user_id", userIds).throwOnError(),
      admin.from("ai_daily_usage").select("day").eq("model", TEST_MODEL).throwOnError(),
    ]);
    const remains = [games, ledger, profiles, accounts, grants, totals].map(({ data }) => data.length);
    assert.deepEqual(remains, [0, 0, 0, 0, 0, 0], "nothing may remain");
    pass("temporary accounts, profiles, games, credits and usage records removed");
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
