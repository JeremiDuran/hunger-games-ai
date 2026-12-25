/**
 * Shared setup for scripts that play games on Supabase DEV.
 * Games and narratives are saved with the same code as the app, using the secret key.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { CANON_74TH_TRIBUTES } from "../../src/config/tribute-presets";
import { generateNarrativeWithMetadata } from "../../src/lib/ai";
import { dbGameStateToEngine } from "../../src/lib/engine/adapters";
import { claimAiRequest, finishAiRequest } from "../../src/lib/persistence/ai-requests";
import { loadEventNarrative } from "../../src/lib/persistence/narratives";
import type { Database, Tables } from "../../src/types/database";
import type { TributeData } from "../../src/types/setup";

process.loadEnvFile(".env.local");

export type DbClient = SupabaseClient<Database>;

const DEV_PROJECT_REF = "nrnwjtwnqfxlzrgjpzaf";
const NARRATIVE_CONCURRENCY = 8;
const CLIENT_OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } };

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local`);
  return value;
}

function devUrl(): string {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  if (!url.includes(DEV_PROJECT_REF)) throw new Error("This script may only run against the DEV project");
  return url;
}

/** Bypasses Row Level Security. */
export function createDevAdmin(): DbClient {
  return createClient<Database>(devUrl(), requireEnv("SUPABASE_SECRET_KEY"), CLIENT_OPTIONS);
}

/** Has the same rights as a visitor's browser. */
export function createDevVisitor(): DbClient {
  return createClient<Database>(devUrl(), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), CLIENT_OPTIONS);
}

/**
 * Creates a temporary account and signs `visitor` in to it. No email is sent, and nobody ever sees its password.
 * Always delete it again with `deleteTestUser`.
 */
export async function signInTestMember(admin: DbClient, visitor: DbClient): Promise<string> {
  const email = `test-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`Could not create the temporary account: ${error.message}`);

  const signIn = await visitor.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    await deleteTestUser(admin, data.user.id);
    throw new Error(`Could not sign in to the temporary account: ${signIn.error.message}`);
  }
  return data.user.id;
}

/** Deletes a temporary user with its games. Usage records outlive their user, so they go first. */
export async function deleteTestUser(admin: DbClient, userId: string) {
  const ledger = await admin.from("usage_ledger").delete().eq("user_id", userId);
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error || ledger.error) {
    throw new Error(`CLEANUP FAILED for user ${userId}: ${(error ?? ledger.error)?.message}`);
  }
}

/** The account that owns the games these scripts keep for inspection. */
export async function findGamemakerId(admin: DbClient): Promise<string> {
  const email = requireEnv("ADMIN_EMAIL").toLowerCase();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
  if (!user) throw new Error("No DEV user has the ADMIN_EMAIL address");
  return user.id;
}

/** The canonical roster from AGENTS.md: 26 tributes across 13 districts. */
export const BENCHMARK_TRIBUTES: TributeData[] = [
  ...CANON_74TH_TRIBUTES,
  {
    id: "larry",
    name: "Larry the Evil Cat",
    district: 13,
    gender: "male",
    personality: "Chaotic, sinister feline predator with razor-sharp claws, night vision, and zero remorse.",
    physicalAspect: "Sleek midnight black fur, glowing sulfur-yellow eyes, lethal razor claws.",
    avatarUrl: null,
  },
  {
    id: "chair",
    name: "Sentient Plastic Chair",
    district: 13,
    gender: "non_binary",
    personality: "Unwavering stoic plastic monobloc lawn chair, impervious to intimidation, panic, or persuasion.",
    physicalAspect: "White molded polypropylene monobloc lawn chair, pristine, weatherproof, and virtually indestructible.",
    avatarUrl: null,
  },
];

/** Loads a game the way the phase route does. */
export async function loadGame(client: DbClient, gameId: string) {
  const [game, roster, alliances, phases] = await Promise.all([
    client.from("games").select("*").eq("id", gameId).single().throwOnError(),
    client.from("tributes").select("*").eq("game_id", gameId).throwOnError(),
    client.from("game_alliances").select("*").eq("game_id", gameId).throwOnError(),
    client.from("game_phases").select("*").eq("game_id", gameId).order("phase_order", { ascending: false }).throwOnError(),
  ]);
  return {
    game: game.data,
    roster: roster.data,
    phases: phases.data,
    /** A fresh engine state each time, because the engine changes the one it is given. */
    engineState: () =>
      dbGameStateToEngine({
        gameRow: game.data,
        tributeRows: roster.data,
        allianceRows: alliances.data,
        latestPhaseRow: phases.data[0] ?? null,
        hasFeastOccurred: phases.data.some((phase) => phase.phase_type === "feast"),
      }),
  };
}

export async function loadPhaseEvents(client: DbClient, phaseId: string) {
  const { data } = await client
    .from("game_phase_events")
    .select("*")
    .eq("phase_id", phaseId)
    .order("event_order", { ascending: true })
    .throwOnError();
  return data;
}

/**
 * Generates and saves one narrative. Fallback text is returned but never saved.
 * With `payerId`, that player pays for it with credits, the way the app does it. Without, it is free.
 */
export async function narrateEvent(admin: DbClient, event: Tables<"game_phase_events">, payerId?: string) {
  const ref = { gameId: event.game_id, eventId: event.id };
  const narrative = await loadEventNarrative(admin, ref);
  if (!narrative) throw new Error(`Event ${event.id} does not exist`);

  const { narrator } = narrative;
  const claim = payerId ? await claimAiRequest(admin, { userId: payerId, story: { eventId: event.id, narrator } }) : null;
  if (claim && claim.status !== "granted") throw new Error(`Event ${event.id} may not be narrated: ${claim.status}`);

  const result = await generateNarrativeWithMetadata(narrative.request, {
    narrator,
    model: process.env.OPENROUTER_DEFAULT_MODEL,
  });
  if (claim) {
    await finishAiRequest(admin, claim.claim_id, result.usage ? { usage: result.usage, text: result.text } : null);
  } else if (!result.isFallback) {
    await admin
      .from("game_phase_events")
      .update({ narrative_text: result.text, narrative_model: result.modelId })
      .eq("id", event.id)
      .eq("narrative_text", "")
      .throwOnError();
  }

  const source = result.isFallback ? `${result.modelId}, not saved` : result.modelId;
  console.log(`   [#${event.event_order} ${event.event_category} | ${source}] ${result.text}`);
  return result;
}

/** One line with what the texts cost. Tokens and dollars come from OpenRouter. */
export function describeNarrativeCost(results: Awaited<ReturnType<typeof narrateEvent>>[]): string {
  const usages = results.flatMap(({ usage }) => usage ?? []);
  const total = (key: "inputTokens" | "outputTokens" | "costUsd") =>
    usages.reduce((sum, usage) => sum + (usage[key] ?? 0), 0);
  const models = [...new Set(usages.map(({ model }) => model))].join(", ") || "no model";
  const cost = total("costUsd");
  return (
    `AI cost: $${cost.toFixed(6)} for ${usages.length} texts ($${(cost / Math.max(usages.length, 1)).toFixed(6)} each), ` +
    `${total("inputTokens")} tokens in, ${total("outputTokens")} out, ${models}`
  );
}

/** Narrates every event of a phase, a few at a time. */
export async function narratePhase(admin: DbClient, phaseId: string, payerId?: string) {
  const queue = (await loadPhaseEvents(admin, phaseId)).values();
  const results: Awaited<ReturnType<typeof narrateEvent>>[] = [];
  await Promise.all(
    Array.from({ length: NARRATIVE_CONCURRENCY }, async () => {
      for (const event of queue) results.push(await narrateEvent(admin, event, payerId));
    })
  );
  return results;
}
