"use client";

import { PauseCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { NARRATORS, type Narrator } from "@/config/narrators";
import { useNarratorChange } from "@/lib/arena/use-narrator-change";
import { useAuth } from "@/lib/auth/auth-context";

interface CreditsPauseNoticeProps {
  gameId: string;
  narrator: Narrator;
  onNarratorChanged: (narrator: Narrator) => void;
  onRetry: () => void;
}

/** Stands in for the story when the player cannot pay for it. */
export function CreditsPauseNotice({ gameId, narrator, onNarratorChanged, onRetry }: CreditsPauseNoticeProps) {
  const t = useTranslations("arena.creditsPause");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { viewer } = useAuth();
  const { change, pendingNarrator } = useNarratorChange(gameId, onNarratorChanged);

  const credits = viewer?.credits;
  const canPayStandard =
    narrator !== "standard" && credits != null && credits.available >= NARRATORS.standard.credits;

  return (
    <div role="status" className="space-y-3 p-4 clip-chamfer-xs border border-amber-500/40 bg-amber-500/10">
      <p className="flex items-center gap-2 text-sm font-mono font-bold text-amber-300">
        <PauseCircle className="size-4 shrink-0" aria-hidden="true" />
        {t("title")}
      </p>
      <p className="text-sm text-foreground">
        {t("body", { price: NARRATORS[narrator].credits })}{" "}
        {canPayStandard &&
          t("standardOffer", { available: credits.available, price: NARRATORS.standard.credits })}{" "}
        {credits &&
          t("renewal", {
            count: credits.monthlyAllowance,
            date: format.dateTime(new Date(credits.renewsOn), { day: "numeric", month: "long", timeZone: "UTC" }),
          })}
      </p>
      <div className="flex flex-wrap gap-3">
        {canPayStandard && (
          <Button
            onClick={() => change("standard")}
            disabled={pendingNarrator !== null}
            className="h-auto min-h-11 px-4 py-2 whitespace-normal"
          >
            {t("continueStandard")}
          </Button>
        )}
        <Button variant="outline" onClick={onRetry} className="min-h-11 border-amber-500/60 px-4">
          {tCommon("retry")}
        </Button>
      </div>
    </div>
  );
}
