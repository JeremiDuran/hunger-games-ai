"use client";

import { PauseCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/auth-context";

/** Stands in for the story when the player cannot pay for it. */
export function CreditsPauseNotice({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("arena.creditsPause");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { viewer } = useAuth();

  return (
    <div role="status" className="space-y-3 p-4 clip-chamfer-xs border border-amber-500/40 bg-amber-500/10">
      <p className="flex items-center gap-2 text-sm font-mono font-bold text-amber-300">
        <PauseCircle className="size-4 shrink-0" aria-hidden="true" />
        {t("title")}
      </p>
      <p className="text-sm text-foreground">
        {t("body")}{" "}
        {viewer?.credits &&
          t("renewal", {
            count: viewer.credits.monthlyAllowance,
            date: format.dateTime(new Date(viewer.credits.renewsOn), { day: "numeric", month: "long", timeZone: "UTC" }),
          })}
      </p>
      <Button variant="outline" onClick={onRetry} className="min-h-11 border-amber-500/60 px-4">
        {tCommon("retry")}
      </Button>
    </div>
  );
}
