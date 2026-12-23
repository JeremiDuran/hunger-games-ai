import { z } from "zod";
import { MAX_TOTAL_TRIBUTES, MIN_TOTAL_TRIBUTES } from "@/config/tribute-presets";
import { arenaSetupSchema, rulesSetupSchema, tributeSchema } from "./setup";

export const gameIdSchema = z.uuid();

/** Body of POST /api/game: the setup wizard state. The server turns it into database rows. */
export const createGameRequestSchema = z.object({
  arena: arenaSetupSchema,
  rules: rulesSetupSchema,
  tributes: z
    .array(tributeSchema)
    .min(MIN_TOTAL_TRIBUTES)
    .max(MAX_TOTAL_TRIBUTES)
    .refine((roster) => roster.length % 2 === 0, { error: "The number of tributes must be even" }),
  /** The game this one replays. The database only keeps the link when both have the same owner. */
  rematchOf: gameIdSchema.optional(),
});

export type CreateGameRequest = z.infer<typeof createGameRequestSchema>;

/** Body of POST /api/game/[id]/phase. */
export const advancePhaseRequestSchema = z.object({
  customPhaseType: z
    .enum(["bloodbath", "day", "night", "feast", "cataclysm", "npc_overload", "arena_event"])
    .optional(),
});
