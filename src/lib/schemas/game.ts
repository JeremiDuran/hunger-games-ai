import { z } from "zod";
import { MAX_TOTAL_TRIBUTES, MIN_TOTAL_TRIBUTES } from "@/config/tribute-presets";
import { arenaSetupSchema, rulesSetupSchema, tributeSchema } from "./setup";

/** Body of POST /api/game: the setup wizard state. The server turns it into database rows. */
export const createGameRequestSchema = z.object({
  arena: arenaSetupSchema,
  rules: rulesSetupSchema,
  tributes: z
    .array(tributeSchema)
    .min(MIN_TOTAL_TRIBUTES)
    .max(MAX_TOTAL_TRIBUTES)
    .refine((roster) => roster.length % 2 === 0, { error: "The number of tributes must be even" }),
});

export type CreateGameRequest = z.infer<typeof createGameRequestSchema>;

/** Body of POST /api/game/[id]/phase. */
export const advancePhaseRequestSchema = z.object({
  customPhaseType: z
    .enum(["bloodbath", "day", "night", "feast", "cataclysm", "npc_overload", "arena_event"])
    .optional(),
});

export const gameIdSchema = z.uuid();
