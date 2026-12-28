"use client";

import React, { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Film, Clock, Zap, Check } from "lucide-react";
import { useSetup } from "@/lib/setup/setup-context";
import type { GamePacing } from "@/types/setup";

export function PacingSelector() {
  const t = useTranslations("setup.rules");
  const { rulesState, updateRules, gameStatus } = useSetup();
  const isEditable = gameStatus === "setup";

  const handlePacingSelect = useCallback(
    (pacing: GamePacing) => {
      if (!isEditable) return;
      updateRules({ pacing });
    },
    [updateRules, isEditable]
  );

  const pacingOptions: {
    id: GamePacing;
    title: string;
    description: string;
    icon: React.ElementType;
  }[] = [
    {
      id: "cinematic",
      title: t("pacingSpeed.cinematic"),
      description: t("pacingSpeed.cinematicDesc"),
      icon: Film,
    },
    {
      id: "normal",
      title: t("pacingSpeed.normal"),
      description: t("pacingSpeed.normalDesc"),
      icon: Clock,
    },
    {
      id: "instant",
      title: t("pacingSpeed.instant"),
      description: t("pacingSpeed.instantDesc"),
      icon: Zap,
    },
  ];

  return (
    <div role="group" aria-labelledby="section-pacing" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {pacingOptions.map((opt) => {
        const isSelected = rulesState.pacing === opt.id;
        const Icon = opt.icon;

        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={isSelected}
            disabled={!isEditable}
            onClick={() => handlePacingSelect(opt.id)}
            className={`p-3.5 text-left clip-chamfer-xs border transition-all duration-200 flex items-center justify-between select-none ${
              !isEditable
                ? isSelected
                  ? "bg-card border-primary/50 opacity-90 cursor-default"
                  : "bg-card/20 border-border/40 opacity-40 cursor-not-allowed"
                : isSelected
                ? "bg-card border-primary/80 shadow-xs ring-1 ring-primary/30 cursor-pointer"
                : "bg-card/30 border-border/60 hover:border-primary/40 hover:bg-card/60 opacity-80 hover:opacity-100 cursor-pointer"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-1.5 clip-chamfer-xs ${
                  isSelected
                    ? "bg-primary/20 text-primary border border-primary/40"
                    : "bg-muted text-muted-foreground border border-border"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div>
                <span className="text-xs font-serif font-bold text-foreground block">
                  {opt.title}
                </span>
                <span className="text-xs text-muted-foreground block">
                  {opt.description}
                </span>
              </div>
            </div>

            <div
              className={`h-3.5 w-3.5 shrink-0 ml-2 rounded-xs border flex items-center justify-center transition-colors ${
                isSelected
                  ? "bg-primary border-primary text-black"
                  : "border-border bg-background"
              }`}
            >
              {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}
