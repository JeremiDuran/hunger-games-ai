/**
 * Hunger Games AI — AI Usage per Game
 *
 * Plays complete games with very different settings on Supabase DEV and reports how many texts, tokens and dollars
 * each game used. A temporary player pays for every text with credits, the way the app does it, and the script checks
 * that the credits and the recorded costs match the saved texts. The players and their games are always deleted.
 * Their cost stays in `ai_daily_usage`, because the money was really spent.
 *
 * Usage: npx tsx scripts/test-usage-scenarios.ts [scenario ...]
 * Without names it plays all scenarios at the same time. Set OPENROUTER_DEFAULT_MODEL to try another model
 * at the price of the narrator.
 */

import assert from "node:assert/strict";
import { ARENA_PRESETS } from "../src/config/arena-presets";
import { estimateGameCredits } from "../src/config/credits";
import { UNKNOWN_REQUEST_COST_USD } from "../src/config/limits";
import { NARRATORS } from "../src/config/narrators";
import { CANON_74TH_TRIBUTES } from "../src/config/tribute-presets";
import { advanceAndSavePhase, createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaHazardSettings, RulesSetupState, TributeData } from "../src/types/setup";
import {
  createDevAdmin,
  createDevVisitor,
  deleteTestUser,
  describeNarrativeCost,
  loadGame,
  loadPhaseEvents,
  narratePhase,
  signInTestMember,
  type DbClient,
} from "./lib/dev-games";

const MAX_PHASES = 80;
/** On top of the monthly credits, so that no game has to pause. */
const EXTRA_CREDITS = 1000;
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
  premium_novel: { tributes: 24, rules: { narrator: "premium" } },
  premium_longest_texts: { tributes: 12, rules: { narrator: "premium" }, longestTexts: true },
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

async function loadAvailableCredits(player: DbClient): Promise<number> {
  const { data } = await player.rpc("get_my_credits").single().throwOnError();
  return data.monthly + data.extra;
}

async function playScenario(admin: DbClient, name: string, scenario: Scenario): Promise<string> {
  const player = createDevVisitor();
  const userId = await signInTestMember(admin, player);
  try {
    await admin
      .rpc("grant_credits", { p_user_id: userId, p_credits: EXTRA_CREDITS, p_reference: `test:${userId}` })
      .throwOnError();
    return await playGame(admin, player, userId, name, scenario);
  } finally {
    await deleteTestUser(admin, userId);
  }
}

async function playGame(
  admin: DbClient,
  player: DbClient,
  userId: string,
  name: string,
  scenario: Scenario
): Promise<string> {
  const creditsBefore = await loadAvailableCredits(player);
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

  const results = await narratePhase(admin, phaseResult.phaseId, userId);
  for (let phase = 1; ; phase++) {
    const { game, engineState, phases } = await loadGame(player, gameId);
    if (game.status === "finished") {
      const events = (await Promise.all(phases.map(({ id }) => loadPhaseEvents(player, id)))).flat();
      assert.equal(events.length, results.length, "every event was narrated once");
      const saved = events.filter((event) => event.narrative_text !== "").length;
      assert.equal(saved, results.filter(({ isFallback }) => !isFallback).length, "fallback text is never saved");
      break;
    }
    assert.ok(phase < MAX_PHASES, `${name} did not finish within ${MAX_PHASES} phases`);
    const next = await advanceAndSavePhase(admin, { userId, gameState: engineState() });
    results.push(...(await narratePhase(admin, next.phaseResult.phaseId, userId)));
  }

  const usages = results.flatMap(({ usage }) => usage ?? []);
  const total = (values: (number | null | undefined)[]) => values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const { data: ledger } = await admin
    .from("usage_ledger")
    .select("credits, cost_usd")
    .eq("user_id", userId)
    .throwOnError();
  const { narrator } = { ...DEFAULT_RULES_STATE, ...scenario.rules };
  const creditsUsed = creditsBefore - (await loadAvailableCredits(player));
  assert.equal(creditsUsed, usages.length * NARRATORS[narrator].credits, "every saved text was paid for, and nothing else");
  assert.equal(total(ledger.map(({ credits }) => credits)), creditsUsed, "the ledger has the same credits");
  const failedCost = (results.length - usages.length) * UNKNOWN_REQUEST_COST_USD;
  const expectedCost = total(usages.map(({ costUsd }) => costUsd)) + failedCost;
  assert.ok(
    Math.abs(total(ledger.map(({ cost_usd }) => cost_usd)) - expectedCost) < 0.000001,
    "the ledger has the cost that OpenRouter reported, and the careful amount for failed requests"
  );

  const average = (key: "inputTokens" | "outputTokens") =>
    Math.round(total(usages.map((usage) => usage[key])) / usages.length);
  const highest = (key: "inputTokens" | "outputTokens" | "costUsd") => Math.max(...usages.map((usage) => usage[key] ?? 0));
  const estimate = estimateGameCredits(scenario.tributes, narrator);
  return (
    `${name} (${scenario.tributes} tributes): ${results.length} texts, ${results.length - usages.length} fallbacks, ` +
    `${creditsUsed} credits (estimate ${estimate.usual}, rarely over ${estimate.high})\n` +
    `   per text: ${average("inputTokens")} in (max ${highest("inputTokens")}), ` +
    `${average("outputTokens")} out (max ${highest("outputTokens")}), max $${highest("costUsd").toFixed(6)}\n` +
    `   ${describeNarrativeCost(results)}`
  );
}

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENARIOS);
  for (const name of names) assert.ok(name in SCENARIOS, `Unknown scenario ${name}`);

  const admin = createDevAdmin();
  const reports = await Promise.allSettled(names.map((name) => playScenario(admin, name, SCENARIOS[name])));

  console.log("\n=== AI usage per game ===");
  reports.forEach((report, index) => {
    if (report.status === "fulfilled") return console.log(report.value);
    console.error(`FAILED ${names[index]}`, report.reason);
    process.exitCode = 1;
  });
  console.log("All test players and games were deleted");
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
