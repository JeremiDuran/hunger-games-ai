"use client";

import { useTranslations } from "next-intl";
import { NarratorPicker } from "@/components/narrator/NarratorPicker";
import { useSetup } from "@/lib/setup/setup-context";

export function NarratorSelector() {
  const t = useTranslations("setup.rules");
  const { rulesState, updateRules, gameStatus } = useSetup();

  return (
    <div className="space-y-3">
      <div>
        <h3 id="narrator-heading" className="text-sm font-mono font-bold uppercase tracking-wider text-foreground">
          {t("narratorHeading")}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t("narratorSubheading")}</p>
      </div>
      <NarratorPicker
        value={rulesState.narrator}
        onChange={(narrator) => updateRules({ narrator })}
        labelledBy="narrator-heading"
        disabled={gameStatus !== "setup"}
        className="md:grid-cols-2"
      />
    </div>
  );
}
