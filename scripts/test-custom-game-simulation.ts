/**
 * Hunger Games AI — Event-by-Event Simulation Check
 *
 * Plays the opening phase of the canonical 26-tribute benchmark on Supabase DEV, generates the
 * narrative of event 1 only (granularity "event_by_event"), and checks what was saved.
 * The game is always deleted afterwards.
 *
 * Usage: npx tsx scripts/test-custom-game-simulation.ts
 */

import assert from "node:assert/strict";
import { createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaSetupState } from "../src/types/setup";
import { BENCHMARK_TRIBUTES, createDevAdmin, findGamemakerId, loadGame, loadPhaseEvents, narrateEvent } from "./lib/dev-games";

const arena: ArenaSetupState = {
  simulationTitle: "Event by Event Check",
  arenaName: "The Floor is Lava Caldera",
  arenaDescription:
    "A volatile subterranean caldera with shifting obsidian plates, rising rivers of incandescent molten magma, crumbling basalt pillars, and blinding sulfurous steam vents.",
  hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
  pacing: "cinematic",
};

async function main() {
  const admin = createDevAdmin();
  const userId = await findGamemakerId(admin);

  const { gameId, phaseResult } = await createAndSaveGame(admin, {
    userId,
    arena,
    rules: { ...DEFAULT_RULES_STATE, turnGranularity: "event_by_event" },
    tributes: BENCHMARK_TRIBUTES,
    limits: null,
  });
  console.log(`Game ${gameId}: ${phaseResult.phaseType}, ${phaseResult.events.length} events, ${phaseResult.fallenTributeIds.length} fallen`);

  try {
    const { game, roster, phases } = await loadGame(admin, gameId);
    assert.equal(game.status, "in_progress");
    assert.equal(roster.length, BENCHMARK_TRIBUTES.length);
    assert.equal(phases.length, 1);
    assert.equal(game.alive_count, BENCHMARK_TRIBUTES.length - phaseResult.fallenTributeIds.length);

    const [firstEvent] = await loadPhaseEvents(admin, phaseResult.phaseId);
    const { text, isFallback } = await narrateEvent(admin, firstEvent);

    const [first, ...rest] = await loadPhaseEvents(admin, phaseResult.phaseId);
    assert.equal(first.narrative_text, isFallback ? "" : text);
    assert.ok(rest.every((event) => event.narrative_text === ""), "only event 1 may be narrated");
    console.log("PASS: the opening phase and the first narrative are saved");
  } finally {
    await admin.from("games").delete().eq("id", gameId).throwOnError();
    console.log(`Deleted test game ${gameId}`);
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
