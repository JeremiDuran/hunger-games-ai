import { describe, expect, it } from "vitest";
import { toGameDbPayload } from "@/lib/schemas/setup";
import { TEST_ARENA, TEST_RULES, TEST_TRIBUTES } from "@/test/game-fixtures";
import type { RulesSetupState, TributeData } from "@/types/setup";
import { savedGameToSetupDraft } from "../from-saved-game";

const toRow = ({ physicalAspect, avatarUrl, ...tribute }: TributeData) => ({
  ...tribute,
  physical_aspect: physicalAspect,
  avatar_url: avatarUrl,
});
const rosterRows = TEST_TRIBUTES.map(toRow);

const customRules: RulesSetupState = {
  ...TEST_RULES,
  pacing: "instant",
  turnGranularity: "full_phase",
  combatLethality: "gritty_survival",
  sponsorGenerosity: "famine",
  muttationTiming: "night_stalkers",
  disasterFrequency: "frequent",
  allianceDynamic: "career_pack",
  enableMidGameFeast: false,
  enableSpecialEvents: false,
  customNpcs: [{ name: "Lava Hound", description: "Made of basalt." }],
  narrativeVoice: "gamemaker_log",
  narrator: "premium",
  victoryCondition: "district_duo_twist",
};

describe("savedGameToSetupDraft", () => {
  it("gives back the arena, rules and tributes that were saved", () => {
    const draft = savedGameToSetupDraft(toGameDbPayload(TEST_ARENA, customRules), rosterRows);

    expect(draft?.arena).toEqual({ ...TEST_ARENA, pacing: "instant" });
    expect(draft?.rules).toEqual(customRules);
    expect(draft?.tributes).toMatchObject({ totalTributes: 24, tributesPerDistrict: 2, districtCount: 12 });
    expect(draft?.tributes.tributes).toHaveLength(24);
    expect(draft?.tributes.tributes).toEqual(expect.arrayContaining(TEST_TRIBUTES.map((t) => expect.objectContaining(t))));
  });

  it("shows the default rule for hazards that were switched off", () => {
    const hazards = { enableBloodbath: false, enableMuttations: false, enableDisasters: false, enableSponsorDrops: false };
    const draft = savedGameToSetupDraft(toGameDbPayload({ ...TEST_ARENA, hazards }, customRules), rosterRows);

    expect(draft?.arena.hazards).toEqual(hazards);
    expect(draft?.rules).toMatchObject({
      sponsorGenerosity: "standard",
      muttationTiming: "climax_only",
      disasterFrequency: "moderate",
    });
  });

  it("fills in rules that an older game never saved", () => {
    const game = { ...toGameDbPayload(TEST_ARENA, TEST_RULES), settings: {} };
    expect(savedGameToSetupDraft(game, rosterRows)).toMatchObject({
      arena: { hazards: { enableBloodbath: true, enableSponsorDrops: true } },
      rules: { combatLethality: "balanced", customNpcs: [] },
    });
  });

  it("recognises three tributes per district", () => {
    const tributes = rosterRows.map((row, index) => ({ ...row, district: Math.floor(index / 3) + 1 }));
    expect(savedGameToSetupDraft(toGameDbPayload(TEST_ARENA, TEST_RULES), tributes)?.tributes).toMatchObject({
      tributesPerDistrict: 3,
      districtCount: 8,
    });
  });

  it("returns null for a game without tributes", () => {
    expect(savedGameToSetupDraft(toGameDbPayload(TEST_ARENA, TEST_RULES), [])).toBeNull();
  });
});
