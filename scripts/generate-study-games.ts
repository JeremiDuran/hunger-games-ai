/**
 * Hunger Games AI — Study Games Generator
 *
 * Creates 3 games on Supabase DEV with different rules, all starting on Day 1 without a bloodbath:
 *   1. Balanced (novel_cinematic, dynamic_pacts)
 *   2. Capitol Spectacle (capitol_broadcast, high_bloodbath, career_pack)
 *   3. Gritty Surveillance (gamemaker_log, gritty_survival, lone_wolves)
 *
 * Each game plays its first phase, checks the engine's event coverage guard and gets AI narratives.
 * The games are kept for comparison under the ADMIN_EMAIL account. The "Study N: …" games of
 * an earlier run on that account are replaced.
 *
 * Usage: npx tsx scripts/generate-study-games.ts
 */

import assert from "node:assert/strict";
import { advanceGamePhase, validatePhaseEventCoverage } from "../src/lib/engine/orchestrator";
import type { EngineTribute } from "../src/lib/engine/types";
import { createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaSetupState, RulesSetupState } from "../src/types/setup";
import { BENCHMARK_TRIBUTES, createDevAdmin, findGamemakerId, loadGame, loadPhaseEvents, narratePhase, type DbClient } from "./lib/dev-games";

type StudyGame = Omit<ArenaSetupState, "pacing"> & { rules: Partial<RulesSetupState> };

const STUDY_GAMES: StudyGame[] = [
  {
    simulationTitle: "Study 1: Balanced Novel (No Bloodbath)",
    arenaName: "The Floor is Lava Caldera",
    arenaDescription:
      "A volatile subterranean caldera with shifting obsidian plates, rising rivers of incandescent molten magma, crumbling basalt pillars, and blinding sulfurous steam vents.",
    hazards: {
      enableBloodbath: false,
      enableMuttations: true,
      enableDisasters: true,
      enableSponsorDrops: true,
    },
    rules: {
      enableMidGameFeast: true,
      combatLethality: "balanced",
      sponsorGenerosity: "standard",
      muttationTiming: "climax_only",
      disasterFrequency: "moderate",
      allianceDynamic: "dynamic_pacts",
      narrativeVoice: "novel_cinematic",
      victoryCondition: "sole_victor",
    },
  },
  {
    simulationTitle: "Study 2: Capitol Spectacle (No Bloodbath)",
    arenaName: "The Whispering Frozen Tundra",
    arenaDescription:
      "A sub-zero arctic expanse of razor-sharp glacial crevasses, howling blizzard whiteouts, mirror-slick frozen lakes, and hollow crystalline ice caverns.",
    hazards: {
      enableBloodbath: false,
      enableMuttations: true,
      enableDisasters: true,
      enableSponsorDrops: true,
    },
    rules: {
      enableMidGameFeast: true,
      combatLethality: "high_bloodbath",
      sponsorGenerosity: "abundance",
      muttationTiming: "night_stalkers",
      disasterFrequency: "frequent",
      allianceDynamic: "career_pack",
      narrativeVoice: "capitol_broadcast",
      victoryCondition: "district_duo_twist",
    },
  },
  {
    simulationTitle: "Study 3: Gritty Surveillance (No Bloodbath)",
    arenaName: "The Drowned Sunken Metropolis",
    arenaDescription:
      "A decaying urban ruin submerged in murky, brackish waters, with rusted steel high-rises, crumbling concrete expressways, and waterlogged subterranean subway tunnels.",
    hazards: {
      enableBloodbath: false,
      enableMuttations: false,
      enableDisasters: true,
      enableSponsorDrops: false,
    },
    rules: {
      enableMidGameFeast: false,
      combatLethality: "gritty_survival",
      sponsorGenerosity: "famine",
      muttationTiming: "climax_only",
      disasterFrequency: "reactive_only",
      allianceDynamic: "lone_wolves",
      narrativeVoice: "gamemaker_log",
      victoryCondition: "sole_victor",
    },
  },
];

async function playStudyGame(admin: DbClient, userId: string, { rules, ...arena }: StudyGame) {
  console.log(`\n${arena.simulationTitle} (${arena.arenaName})`);

  const { gameId, phaseResult, nextGameState } = await createAndSaveGame(admin, {
    userId,
    arena: { ...arena, pacing: "cinematic" },
    rules: { ...DEFAULT_RULES_STATE, turnGranularity: "full_phase", ...rules },
    tributes: BENCHMARK_TRIBUTES,
    limits: null,
  });
  console.log(`Game ${gameId}: ${phaseResult.events.length} events, ${phaseResult.fallenTributeIds.length} fallen`);

  assert.equal(phaseResult.phaseType, "day");
  assert.equal(phaseResult.dayNumber, 1);

  // Everyone was alive when this phase started.
  const startingRoster = new Map<string, EngineTribute>(
    Array.from(phaseResult.updatedTributes, ([id, tribute]) => [id, { ...tribute, status: "alive" }])
  );
  assert.ok(validatePhaseEventCoverage({ livingTributes: startingRoster, phaseEvents: phaseResult.events }).isValid);

  // Without its first event the phase leaves someone out, unless they also appear in another event.
  const incompleteEvents = phaseResult.events.slice(1);
  if (!validatePhaseEventCoverage({ livingTributes: startingRoster, phaseEvents: incompleteEvents }).isValid) {
    assert.throws(
      () => advanceGamePhase({ gameState: { ...nextGameState, tributes: startingRoster }, previousPhaseEvents: incompleteEvents }),
      /Phase event coverage incomplete/
    );
    console.log("PASS: the engine refuses to continue after an incomplete phase");
  }

  const narratives = await narratePhase(admin, phaseResult.phaseId);
  const generated = narratives.filter(({ isFallback }) => !isFallback).length;
  const saved = (await loadPhaseEvents(admin, phaseResult.phaseId)).filter((event) => event.narrative_text !== "").length;
  assert.equal(saved, generated);

  const { game, roster } = await loadGame(admin, gameId);
  assert.equal(roster.length, BENCHMARK_TRIBUTES.length);
  assert.equal(game.alive_count, BENCHMARK_TRIBUTES.length - phaseResult.fallenTributeIds.length);
  console.log(`PASS: saved ${saved} of ${phaseResult.events.length} narratives, the rest can be generated in the app`);
}

async function main() {
  const admin = createDevAdmin();
  const userId = await findGamemakerId(admin);

  await admin
    .from("games")
    .delete()
    .eq("user_id", userId)
    .in("title", STUDY_GAMES.map(({ simulationTitle }) => simulationTitle))
    .throwOnError();

  for (const study of STUDY_GAMES) await playStudyGame(admin, userId, study);
  console.log("\nAll 3 games are kept on Supabase DEV.");
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
