import type { RulesSetupState } from "@/types/setup";

/** The message under `setup.rules` that names each choice. */
export const RULE_LABEL_KEYS = {
  pacing: {
    cinematic: "pacingSpeed.cinematic",
    normal: "pacingSpeed.normal",
    instant: "pacingSpeed.instant",
  },
  combatLethality: {
    balanced: "combat.balanced",
    high_bloodbath: "combat.highBloodbath",
    gritty_survival: "combat.grittySurvival",
  },
  allianceDynamic: {
    dynamic_pacts: "alliances.dynamicPacts",
    lone_wolves: "alliances.loneWolves",
    career_pack: "alliances.careerPack",
  },
  narrativeVoice: {
    novel_cinematic: "narrativeVoice.novel",
    capitol_broadcast: "narrativeVoice.broadcast",
    gamemaker_log: "narrativeVoice.log",
  },
  victoryCondition: {
    sole_victor: "victory.soleVictor",
    district_duo_twist: "victory.districtDuo",
    no_victors: "victory.noVictors",
  },
} as const satisfies { [Rule in keyof RulesSetupState]?: Partial<Record<string, string>> };
