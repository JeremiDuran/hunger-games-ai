import { CANON_74TH_TRIBUTES } from "@/config/tribute-presets";
import { DEFAULT_RULES_STATE } from "@/lib/schemas/setup";
import type { ArenaSetupState, RulesSetupState, TributeData } from "@/types/setup";

export const TEST_ARENA: ArenaSetupState = {
  simulationTitle: "The Lava Trials",
  arenaName: "The Floor is Lava Caldera",
  arenaDescription: "A volcanic crater with rivers of lava and unstable basalt islands.",
  pacing: "cinematic",
  hazards: {
    enableBloodbath: true,
    enableMuttations: true,
    enableDisasters: true,
    enableSponsorDrops: true,
  },
};

export const TEST_RULES: RulesSetupState = { ...DEFAULT_RULES_STATE };

export const TEST_TRIBUTES: TributeData[] = [...CANON_74TH_TRIBUTES];
