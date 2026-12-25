/** Turns a saved game back into setup wizard state, so it can be played again. The reverse of `toGameDbPayload`. */

import { z } from "zod";
import { getValidTributesPerDistrict } from "@/config/tribute-presets";
import { arenaSetupSchema, rulesSetupSchema, tributesSetupSchema } from "@/lib/schemas/setup";
import type { Tables } from "@/types/database";
import type { SetupDraft } from "@/types/setup";

type SavedGame = Pick<Tables<"games">, "title" | "arena_name" | "arena_description" | "settings" | "narrator">;
type SavedTribute = Pick<
  Tables<"tributes">,
  "id" | "name" | "district" | "gender" | "personality" | "physical_aspect" | "avatar_url"
>;

const savedSettingsSchema = z.record(z.string(), z.unknown());

/** Rules of a switched-off hazard are saved as "disabled"; the wizard shows their default instead. */
const orDefault = (value: unknown) => (value === "disabled" ? undefined : value);
/** The engine treats a hazard that was never saved as switched on. */
const orEnabled = (value: unknown) => value ?? true;

/** Tributes per district, when every district has the same number. Otherwise the first layout that fits. */
function findTributesPerDistrict(tributes: SavedTribute[]) {
  const layouts = getValidTributesPerDistrict(tributes.length);
  const districtCount = new Set(tributes.map((tribute) => tribute.district)).size;
  return layouts.find((perDistrict) => perDistrict * districtCount === tributes.length) ?? layouts[0];
}

/**
 * Returns null when the game cannot be set up again, for example because its roster was never saved.
 * Mutts invented during play live in `runtime_npcs` and are left out on purpose: a rematch starts clean.
 */
export function savedGameToSetupDraft(game: SavedGame, tributes: SavedTribute[]): SetupDraft | null {
  const settings = savedSettingsSchema.safeParse(game.settings);
  if (!settings.success) return null;
  const saved = settings.data;

  const arena = arenaSetupSchema.safeParse({
    simulationTitle: game.title,
    arenaName: game.arena_name,
    arenaDescription: game.arena_description,
    hazards: {
      enableBloodbath: orEnabled(saved.enable_bloodbath),
      enableMuttations: orEnabled(saved.enable_muttations),
      enableDisasters: orEnabled(saved.enable_disasters),
      enableSponsorDrops: orEnabled(saved.enable_sponsor_drops),
    },
    pacing: saved.pacing,
  });

  const rules = rulesSetupSchema.safeParse({
    turnGranularity: saved.turn_granularity,
    pacing: saved.pacing,
    combatLethality: saved.combat_lethality,
    sponsorGenerosity: orDefault(saved.sponsor_generosity),
    muttationTiming: orDefault(saved.muttation_timing),
    disasterFrequency: orDefault(saved.disaster_frequency),
    allianceDynamic: saved.alliance_dynamic,
    enableMidGameFeast: saved.enable_mid_game_feast,
    enableSpecialEvents: saved.enable_special_events,
    customNpcs: saved.custom_npcs,
    narrativeVoice: saved.narrative_voice,
    narrator: game.narrator,
    victoryCondition: saved.victory_condition,
  });

  const tributesPerDistrict = findTributesPerDistrict(tributes);
  const roster = tributesSetupSchema.safeParse({
    totalTributes: tributes.length,
    tributesPerDistrict,
    districtCount: tributes.length / tributesPerDistrict,
    tributes: tributes
      .toSorted((a, b) => a.district - b.district || a.name.localeCompare(b.name))
      .map((tribute) => ({
        id: tribute.id,
        name: tribute.name,
        district: tribute.district,
        gender: tribute.gender,
        personality: tribute.personality ?? undefined,
        physicalAspect: tribute.physical_aspect ?? undefined,
        avatarUrl: tribute.avatar_url,
      })),
  });

  if (!arena.success || !rules.success || !roster.success) return null;
  return { arena: arena.data, rules: rules.data, tributes: roster.data };
}
