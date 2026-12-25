"use client";

import { useFormatter, useTranslations } from "next-intl";
import { estimateGameCredits } from "@/config/credits";
import { useAuth } from "@/lib/auth/auth-context";

/** What the game will probably cost, and a warning when that may be more than the player has. */
export function CreditsEstimate({ tributeCount }: { tributeCount: number }) {
  const t = useTranslations("setup.summary.credits");
  const format = useFormatter();
  const { viewer } = useAuth();
  if (!viewer?.credits) return null;

  const { available, renewsOn } = viewer.credits;
  const { usual, high } = estimateGameCredits(tributeCount);

  return (
    <div className="w-full max-w-lg space-y-1 text-center text-balance text-sm font-mono text-muted-foreground">
      <p>{t("estimate", { usual, high })}</p>
      <p className="font-bold text-foreground">{t("available", { count: available })}</p>
      {available < high && (
        <p className="text-amber-400">
          {t("mayPause", {
            date: format.dateTime(new Date(renewsOn), { day: "numeric", month: "long", timeZone: "UTC" }),
          })}
        </p>
      )}
    </div>
  );
}
