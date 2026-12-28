import { useTranslations } from "next-intl";
import type { PhaseType } from "@/lib/engine/types";
import type { Tables } from "@/types/database";

export type PhaseMoment = Pick<Tables<"game_phases">, "phase_type" | "day_number">;

/** Names a phase and its day. The bloodbath comes before the first day. */
export function usePhaseTitle() {
  const t = useTranslations("game");

  return ({ phase_type, day_number }: PhaseMoment) => {
    // The database only accepts these types.
    const phase = t(`phases.${phase_type as PhaseType}`);
    return phase_type === "bloodbath" ? phase : t("phaseOfDay", { day: day_number, phase });
  };
}
