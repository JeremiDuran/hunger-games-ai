/**
 * Hunger Games AI — Autoplay Simulation & Match Analytics
 *
 * Plays the canonical 26-tribute roster on Supabase DEV until the game ends (granularity "autoplay"),
 * narrates every event, checks the saved result and prints statistics.
 * The game is kept for replay in the app unless PURGE_TEST_GAME=true. No other game is touched.
 *
 * Usage: npx tsx scripts/test-autoplay-simulation.ts
 */

import assert from "node:assert/strict";
import type { AdvancePhaseOutput } from "../src/lib/engine/orchestrator";
import type { TributeStateDelta } from "../src/lib/engine/types";
import { advanceAndSavePhase, createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaSetupState, RulesSetupState } from "../src/types/setup";
import { BENCHMARK_TRIBUTES, createDevAdmin, findGamemakerId, loadGame, loadPhaseEvents, narratePhase, type DbClient } from "./lib/dev-games";

const MAX_PHASES = 60;

const arena: ArenaSetupState = {
  simulationTitle: "Autoplay Benchmark: Sawmill Complex",
  arenaName: "Sawmill Complex",
  arenaDescription:
    "An massive industrial logging site, evyrthing is made wood, sawdust scatters all over the place, massive logs are everyhere on the ground, stacked in silos, or hanging by ropes attchd the sealing, most building are several stories high with opne windows.On the ground moving saws are prsent, unknow is their purpose.",
  hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
  pacing: "cinematic",
};

const rules: RulesSetupState = {
  ...DEFAULT_RULES_STATE,
  turnGranularity: "autoplay",
  combatLethality: "gritty_survival",
  sponsorGenerosity: "famine",
  allianceDynamic: "lone_wolves",
  narrativeVoice: "gamemaker_log",
  victoryCondition: "district_duo_twist",
};

type Counts = Map<string, number>;

const stats = {
  events: 0,
  generatedNarratives: 0,
  categories: new Map() as Counts,
  looted: new Map() as Counts,
  consumed: new Map() as Counts,
  models: new Map() as Counts,
};

function count(counts: Counts, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function countItems(counts: Counts, items: TributeStateDelta["itemsGained"] = []) {
  for (const item of items) count(counts, typeof item === "string" ? item : item.name);
}

function printCounts(label: string, counts: Counts, limit = 6) {
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);
  console.log(`${label}: ${top.map(([key, total]) => `${key} x${total}`).join(", ") || "none"}`);
}

async function recordPhase(admin: DbClient, { phaseResult }: Pick<AdvancePhaseOutput, "phaseResult">) {
  const fallen = phaseResult.fallenTributeIds.map((id) => phaseResult.updatedTributes.get(id)?.name);
  console.log(
    `\nPhase ${phaseResult.phaseOrder} (day ${phaseResult.dayNumber}, ${phaseResult.phaseType}): ` +
      `${phaseResult.events.length} events, fallen: ${fallen.join(", ") || "nobody"}`
  );

  for (const event of phaseResult.events) {
    stats.events++;
    count(stats.categories, event.eventCategory);
    for (const delta of Object.values(event.stateDeltas)) {
      countItems(stats.looted, delta.itemsGained);
      countItems(stats.consumed, delta.itemsConsumed);
    }
  }

  for (const { modelId, isFallback } of await narratePhase(admin, phaseResult.phaseId)) {
    count(stats.models, modelId);
    if (!isFallback) stats.generatedNarratives++;
  }
}

async function playToTheEnd(admin: DbClient, userId: string, gameId: string) {
  for (let i = 0; i < MAX_PHASES; i++) {
    const { game, engineState } = await loadGame(admin, gameId);
    if (game.status === "finished") return;
    await recordPhase(admin, await advanceAndSavePhase(admin, { userId, gameState: engineState() }));
  }
  throw new Error(`Game did not finish within ${MAX_PHASES} phases`);
}

async function checkAndReport(admin: DbClient, gameId: string) {
  const { game, roster, phases } = await loadGame(admin, gameId);
  const events = (await Promise.all(phases.map((phase) => loadPhaseEvents(admin, phase.id)))).flat();
  const victors = roster.filter((tribute) => tribute.status === "alive");
  const dead = roster.filter((tribute) => tribute.status === "dead");
  const isDraw = victors.length === 0;

  assert.equal(game.status, "finished");
  assert.ok(game.ended_at);
  assert.equal(roster.length, BENCHMARK_TRIBUTES.length);
  assert.equal(victors.length + dead.length, roster.length);
  assert.equal(game.phase_count, phases.length);
  assert.ok(victors.length <= 2, "at most a district duo wins");
  assert.equal(new Set(victors.map((victor) => victor.district)).size, isDraw ? 0 : 1);
  assert.ok(victors.every((victor) => victor.placement === 1));
  assert.equal(victors.some((victor) => victor.id === game.winner_id), !isDraw);
  assert.ok(dead.every(({ placement }) => placement !== null && placement >= 2 && placement <= roster.length));
  if (!isDraw) assert.equal(new Set(dead.map((tribute) => tribute.placement)).size, dead.length);
  assert.equal(events.length, stats.events);
  assert.equal(events.filter((event) => event.narrative_text !== "").length, stats.generatedNarratives);
  console.log("\nPASS: the saved game matches what was played");

  console.log(`\nVictor: ${victors.map((v) => `${v.name} (district ${v.district}, ${v.kill_count} kills)`).join(" and ") || "nobody"}`);
  console.log(`${game.current_day} days, ${phases.length} phases, ${stats.events} events, ${stats.generatedNarratives} AI narratives`);
  printCounts("Events", stats.categories);
  printCounts("Most looted", stats.looted);
  printCounts("Most consumed", stats.consumed);
  printCounts("Models", stats.models);

  console.log("Top 10:");
  const ranking = [...roster].sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99));
  for (const tribute of ranking.slice(0, 10)) {
    console.log(`  #${tribute.placement} ${tribute.name} (district ${tribute.district}, ${tribute.kill_count} kills)`);
  }
}

async function main() {
  const admin = createDevAdmin();
  const userId = await findGamemakerId(admin);
  const { gameId, ...opening } = await createAndSaveGame(admin, {
    userId,
    arena,
    rules,
    tributes: BENCHMARK_TRIBUTES,
    limits: null,
  });
  console.log(`Game ${gameId}`);

  try {
    await recordPhase(admin, opening);
    await playToTheEnd(admin, userId, gameId);
    await checkAndReport(admin, gameId);
  } finally {
    if (process.env.PURGE_TEST_GAME === "true") {
      await admin.from("games").delete().eq("id", gameId).throwOnError();
      console.log(`Deleted test game ${gameId}`);
    } else {
      console.log(`Kept game ${gameId} on Supabase DEV`);
    }
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
