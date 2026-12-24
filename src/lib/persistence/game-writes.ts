/**
 * Saves engine results through the transactional database functions, so a phase is stored completely or not at all.
 * Takes the admin client as an argument so route handlers and scripts share the same code.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { GameLimits } from "@/config/limits";
import {
  dbGameStateToEngine,
  deriveGameSeed,
  engineAllianceToDbPayload,
  enginePhaseResultToDbPayloads,
  engineTributeToDbUpdate,
  initializeEngineRoster,
} from "@/lib/engine/adapters";
import { bootstrapInitialAlliances } from "@/lib/engine/alliances";
import { advanceGamePhase, type AdvancePhaseOutput } from "@/lib/engine/orchestrator";
import { createPRNG } from "@/lib/engine/prng";
import type { EngineGameState, EngineTribute } from "@/lib/engine/types";
import { toGameDbPayload } from "@/lib/schemas/setup";
import type { Database, Json } from "@/types/database";
import type { ArenaSetupState, RulesSetupState, TributeData } from "@/types/setup";

type AdminClient = SupabaseClient<Database>;

export type GameWriteErrorCode =
  | "not_found"
  | "conflict"
  | "active_game"
  | "limit_reached"
  | "storage_full"
  | "unexpected";

export class GameWriteError extends Error {
  constructor(
    readonly code: GameWriteErrorCode,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "GameWriteError";
  }
}

/** Raised by `commit_game_phase`, `create_game` and `check_game_limits`. */
const DB_ERROR_CODES: Record<string, GameWriteErrorCode> = {
  PT404: "not_found",
  PT409: "conflict",
  PT423: "active_game",
  PT429: "limit_reached",
  PT507: "storage_full",
};

function toGameWriteError(error: { code: string; message: string }): GameWriteError {
  return new GameWriteError(DB_ERROR_CODES[error.code] ?? "unexpected", error.message, { cause: error });
}

/**
 * JSON columns and arguments: drops `undefined`, proves the value is plain JSON, and replaces half characters, which
 * Postgres would refuse.
 */
function toJson(value: unknown): Json {
  const text = JSON.stringify(value, (_key, item: unknown) => (typeof item === "string" ? item.toWellFormed() : item));
  return JSON.parse(text) as Json; // JSON.parse only produces JSON values
}

function toLimitArgs(limits: GameLimits | null, replaceUnfinished = false) {
  return {
    max_daily: limits?.maxDaily ?? null,
    max_stored: limits?.maxStored ?? null,
    max_unfinished: limits?.maxUnfinished ?? null,
    replace_unfinished: replaceUnfinished,
  };
}

/**
 * Throws a `GameWriteError` when the player may not create another game. `createAndSaveGame` checks the same again:
 * this is for refusing before any other work, such as an AI request.
 */
export async function checkGameLimits(
  admin: AdminClient,
  params: { userId: string; limits: GameLimits; replaceUnfinished: boolean }
): Promise<void> {
  const { error } = await admin.rpc("check_game_limits", {
    p_user_id: params.userId,
    p_limits: toLimitArgs(params.limits, params.replaceUnfinished),
  });
  if (error) throw toGameWriteError(error);
}

/**
 * Runs the next phase and prepares it for saving.
 * The engine appends new mutts to `settings.customNpcs` in place, so they are counted before it runs.
 */
export function runPhase(gameState: EngineGameState) {
  const knownNpcCount = gameState.settings.customNpcs?.length ?? 0;
  const output = advanceGamePhase({ gameState });
  return { ...output, dbArgs: toPhaseArgs(output, knownNpcCount) };
}

function toPhaseArgs({ phaseResult, nextGameState }: AdvancePhaseOutput, knownNpcCount: number) {
  const { phaseRow, eventRows } = enginePhaseResultToDbPayloads(phaseResult);

  return {
    p_phase: toJson(phaseRow),
    p_events: toJson(eventRows),
    p_tributes: toJson(
      Array.from(phaseResult.updatedTributes.values(), (tribute) => ({
        id: tribute.id,
        ...engineTributeToDbUpdate(tribute),
      }))
    ),
    p_alliances: toJson(
      Array.from(nextGameState.alliances.values(), (alliance) =>
        engineAllianceToDbPayload({
          ...alliance,
          formedPhaseId: toSavedPhaseId(alliance.formedPhaseId, phaseResult.phaseId),
          dissolvedPhaseId: toSavedPhaseId(alliance.dissolvedPhaseId, phaseResult.phaseId),
        })
      )
    ),
    p_new_npcs: toJson((nextGameState.settings.customNpcs ?? []).slice(knownNpcCount)),
    p_is_finished: nextGameState.status === "finished",
    // Null when nobody has won. Generated types cannot express nullable function arguments.
    p_winner_id: (phaseResult.winnerIds?.[0] ?? null) as string,
  };
}

/**
 * The engine marks alliance changes with a label such as "phase-a1b2c3-d2" while the phase is still running.
 * Saved phases always have a UUID, so any other value means the phase being saved now.
 */
function toSavedPhaseId(phaseId: string | null | undefined, currentPhaseId: string): string | null {
  if (!phaseId) return null;
  return z.guid().safeParse(phaseId).success ? phaseId : currentPhaseId;
}

/** Runs and saves the next phase of an existing game. */
export async function advanceAndSavePhase(
  admin: AdminClient,
  params: { userId: string; gameState: EngineGameState }
): Promise<AdvancePhaseOutput> {
  const { phaseResult, nextGameState, dbArgs } = runPhase(params.gameState);

  const { error } = await admin.rpc("commit_game_phase", {
    p_user_id: params.userId,
    p_game_id: params.gameState.gameId,
    ...dbArgs,
  });
  if (error) throw toGameWriteError(error);

  return { phaseResult, nextGameState };
}

export interface NewGameInput {
  userId: string;
  arena: ArenaSetupState;
  rules: RulesSetupState;
  tributes: TributeData[];
  /** The game this one replays. */
  rematchOf?: string;
  cornucopiaDescription?: string;
  /** Null only for scripts. */
  limits: GameLimits | null;
  /** Deletes the player's unfinished games first. */
  replaceUnfinished?: boolean;
}

/** Creates a game, its roster and its opening phase in one transaction. */
export async function createAndSaveGame(admin: AdminClient, input: NewGameInput) {
  const gameId = crypto.randomUUID();
  const { settings: baseSettings, ...gameFields } = toGameDbPayload(input.arena, input.rules);
  const settings = input.cornucopiaDescription
    ? { ...baseSettings, cornucopia_description: input.cornucopiaDescription }
    : baseSettings;

  // Setup uses local IDs such as "t-1"; the database needs real ones.
  const roster = initializeEngineRoster(
    input.tributes.map((tribute) => ({ ...tribute, id: crypto.randomUUID() })),
    gameId
  );

  const openingState = dbGameStateToEngine({
    gameRow: {
      id: gameId,
      ...gameFields,
      settings,
      runtime_npcs: [],
      current_day: 0,
      current_phase_type: settings.enable_bloodbath ? "bloodbath" : "day",
      status: "in_progress",
      winner_id: null,
    },
    tributeRows: [],
    hasFeastOccurred: false,
  });

  const { phaseResult, nextGameState, dbArgs } = runPhase({
    ...openingState,
    tributes: roster,
    alliances:
      settings.alliance_dynamic === "lone_wolves"
        ? new Map()
        : bootstrapInitialAlliances(
            Array.from(roster.values()),
            settings.alliance_dynamic,
            gameId,
            createPRNG(deriveGameSeed(gameId))
          ),
    cornucopiaDescription: input.cornucopiaDescription,
  });

  const { error } = await admin.rpc("create_game", {
    p_user_id: input.userId,
    p_game: toJson({ id: gameId, ...gameFields, settings, rematch_of: input.rematchOf }),
    p_roster: toJson(Array.from(roster.values(), toRosterRow)),
    p_limits: toLimitArgs(input.limits, input.replaceUnfinished),
    ...dbArgs,
  });
  if (error) throw toGameWriteError(error);

  return { gameId, phaseResult, nextGameState };
}

function toRosterRow(tribute: EngineTribute) {
  return {
    id: tribute.id,
    name: tribute.name,
    district: tribute.district,
    gender: tribute.gender,
    personality: tribute.personality,
    physical_aspect: tribute.physicalAspect,
    avatar_url: tribute.avatarUrl,
    stats: engineTributeToDbUpdate(tribute).stats,
  };
}
