/**
 * Hunger Games AI — AI Usage per Game
 *
 * Plays complete games with very different settings on Supabase DEV, narrates every event and reports how many
 * texts, tokens and dollars each game used. These numbers are the base for player credits.
 * The games are always deleted.
 *
 * Usage: npx tsx scripts/test-usage-scenarios.ts [scenario ...]
 * Without names it plays all scenarios at the same time. Set OPENROUTER_DEFAULT_MODEL to try another model.
 */

import assert from "node:assert/strict";
import { ARENA_PRESETS } from "../src/config/arena-presets";
import { CANON_74TH_TRIBUTES } from "../src/config/tribute-presets";
import { advanceAndSavePhase, createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaHazardSettings, RulesSetupState, TributeData } from "../src/types/setup";
import {
  createDevAdmin,
  describeNarrativeCost,
  findGamemakerId,
  loadGame,
  loadPhaseEvents,
  narratePhase,
  type DbClient,
} from "./lib/dev-games";

const MAX_PHASES = 80;
const ALL_HAZARDS: ArenaHazardSettings = {
  enableBloodbath: true,
  enableMuttations: true,
  enableDisasters: true,
  enableSponsorDrops: true,
};

interface Scenario {
  tributes: number;
  rules: Partial<RulesSetupState>;
  hazards?: Partial<ArenaHazardSettings>;
  /** Fills every text field up to its limit, for the most expensive prompts. */
  longestTexts?: boolean;
}

const SCENARIOS: Record<string, Scenario> = {
  small_fast_log: {
    tributes: 12,
    rules: { narrativeVoice: "gamemaker_log", combatLethality: "high_bloodbath", turnGranularity: "full_phase" },
  },
  classic_novel: { tributes: 24, rules: {} },
  capitol_show: {
    tributes: 24,
    rules: {
      narrativeVoice: "capitol_broadcast",
      sponsorGenerosity: "abundance",
      muttationTiming: "night_stalkers",
      disasterFrequency: "frequent",
      allianceDynamic: "career_pack",
      victoryCondition: "district_duo_twist",
    },
  },
  gritty_no_bloodbath: {
    tributes: 24,
    rules: {
      combatLethality: "gritty_survival",
      sponsorGenerosity: "famine",
      allianceDynamic: "lone_wolves",
      turnGranularity: "autoplay",
    },
    hazards: { enableBloodbath: false },
  },
  huge_novel: { tributes: 48, rules: {} },
  longest_texts: { tributes: 24, rules: { muttationTiming: "night_stalkers" }, longestTexts: true },
};

const fill = (text: string, length: number) => text.repeat(Math.ceil(length / text.length)).slice(0, length).trim();

function createRoster({ tributes, longestTexts }: Scenario): TributeData[] {
  return Array.from({ length: tributes }, (_, index) => {
    const canon = CANON_74TH_TRIBUTES[index % CANON_74TH_TRIBUTES.length];
    const name = index < CANON_74TH_TRIBUTES.length ? canon.name : `${canon.name} the Second`;
    return {
      ...canon,
      id: `t-${index}`,
      district: Math.floor(index / 2) + 1,
      name: longestTexts ? fill(`${name} of the Endless Titles `, 60) : name,
      personality: longestTexts ? fill(`${canon.personality} `, 280) : canon.personality,
      physicalAspect: longestTexts ? fill(`${canon.physicalAspect} `, 280) : canon.physicalAspect,
      avatarUrl: null,
    };
  });
}

async function playScenario(admin: DbClient, userId: string, name: string, scenario: Scenario): Promise<string> {
  const preset = ARENA_PRESETS[Object.keys(SCENARIOS).indexOf(name) % ARENA_PRESETS.length];
  const { gameId, phaseResult } = await createAndSaveGame(admin, {
    userId,
    arena: {
      simulationTitle: `Usage Check: ${name}`,
      arenaName: preset.arenaName,
      arenaDescription: scenario.longestTexts ? fill(`${preset.description} `, 1200) : preset.description,
      hazards: { ...ALL_HAZARDS, ...scenario.hazards },
      pacing: "cinematic",
    },
    rules: { ...DEFAULT_RULES_STATE, ...scenario.rules },
    tributes: createRoster(scenario),
    limits: null,
  });

  try {
    const results = await narratePhase(admin, phaseResult.phaseId);
    for (let phase = 1; ; phase++) {
      const { game, engineState, phases } = await loadGame(admin, gameId);
      if (game.status === "finished") {
        const events = (await Promise.all(phases.map(({ id }) => loadPhaseEvents(admin, id)))).flat();
        const saved = events.filter((event) => event.narrative_text !== "").length;
        assert.equal(events.length, results.length, "every event was narrated once");
        assert.equal(saved, results.filter(({ isFallback }) => !isFallback).length, "fallback text is never saved");
        break;
      }
      assert.ok(phase < MAX_PHASES, `${name} did not finish within ${MAX_PHASES} phases`);
      const next = await advanceAndSavePhase(admin, { userId, gameState: engineState() });
      results.push(...(await narratePhase(admin, next.phaseResult.phaseId)));
    }

    const usages = results.flatMap(({ usage }) => usage ?? []);
    const average = (key: "inputTokens" | "outputTokens") =>
      Math.round(usages.reduce((sum, usage) => sum + (usage[key] ?? 0), 0) / usages.length);
    const highest = (key: "inputTokens" | "outputTokens" | "costUsd") => Math.max(...usages.map((usage) => usage[key] ?? 0));
    return (
      `${name} (${scenario.tributes} tributes): ${results.length} texts, ${results.length - usages.length} fallbacks\n` +
      `   per text: ${average("inputTokens")} in (max ${highest("inputTokens")}), ` +
      `${average("outputTokens")} out (max ${highest("outputTokens")}), max $${highest("costUsd").toFixed(6)}\n` +
      `   ${describeNarrativeCost(results)}`
    );
  } finally {
    await admin.from("games").delete().eq("id", gameId).throwOnError();
  }
}

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENARIOS);
  for (const name of names) assert.ok(name in SCENARIOS, `Unknown scenario ${name}`);

  const admin = createDevAdmin();
  const userId = await findGamemakerId(admin);
  const reports = await Promise.allSettled(names.map((name) => playScenario(admin, userId, name, SCENARIOS[name])));

  console.log("\n=== AI usage per game ===");
  reports.forEach((report, index) => {
    if (report.status === "fulfilled") return console.log(report.value);
    console.error(`FAILED ${names[index]}`, report.reason);
    process.exitCode = 1;
  });
  console.log("All test games were deleted");
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
