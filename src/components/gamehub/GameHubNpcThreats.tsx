"use client";

import React, { useState } from "react";
import { Skull, ShieldAlert, Crosshair, Biohazard } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { MuttClashRecord } from "@/lib/arena/use-game-hub";
import { usePhaseTitle } from "@/lib/arena/use-phase-title";

interface GameHubNpcThreatsProps {
  muttThreats: {
    encountered: MuttClashRecord[];
    catalog: Array<{ name: string; description: string }>;
  };
}

export function GameHubNpcThreats({
  muttThreats,
}: GameHubNpcThreatsProps) {
  const t = useTranslations("gamehub.mutts");
  const getPhaseTitle = usePhaseTitle();
  const format = useFormatter();

  const [activeTab, setActiveTab] = useState<"encountered" | "catalog">(
    "encountered"
  );

  return (
    <div className="space-y-6">
      <div className="flex">
        {/* Section Tabs */}
        <div className="max-w-full flex items-center gap-1.5 overflow-x-auto p-1 clip-chamfer-xs bg-muted/60 border border-border">
          <button
            type="button"
            onClick={() => setActiveTab("encountered")}
            aria-pressed={activeTab === "encountered"}
            className={`inline-flex shrink-0 min-h-11 md:min-h-0 items-center gap-1.5 px-3 py-1.5 clip-chamfer-xs text-xs font-mono font-bold uppercase transition-colors cursor-pointer ${
              activeTab === "encountered"
                ? "bg-card text-foreground shadow-sm border border-border"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
            <span>{t("encounteredTab")}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("catalog")}
            aria-pressed={activeTab === "catalog"}
            className={`inline-flex shrink-0 min-h-11 md:min-h-0 items-center gap-1.5 px-3 py-1.5 clip-chamfer-xs text-xs font-mono font-bold uppercase transition-colors cursor-pointer ${
              activeTab === "catalog"
                ? "bg-card text-foreground shadow-sm border border-border"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Biohazard className="h-3.5 w-3.5 text-amber-400" />
            <span>{t("catalogTab")}</span>
          </button>
        </div>
      </div>

      {/* Encountered Threats History */}
      {activeTab === "encountered" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {muttThreats.encountered.map((rec, idx) => (
            <div
              key={idx}
              className="p-4 clip-chamfer-xs bg-card/85 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 clip-chamfer-xs bg-red-500/15 border border-red-500/40 text-red-400 font-mono font-bold text-xs uppercase">
                    {getPhaseTitle(rec.phase)}
                  </span>
                  <h3 className="font-serif font-black text-sm uppercase text-foreground">
                    {t(`kind.${rec.kind}`)}
                  </h3>
                </div>

                {rec.targetTributeNames.length > 0 && (
                  <p className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                    <Crosshair className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    {t("threatTargets", { names: format.list(rec.targetTributeNames) })}
                  </p>
                )}
              </div>

              {rec.casualtyCount > 0 && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 clip-chamfer-xs bg-red-500/20 text-red-300 border border-red-500/50 text-xs font-mono font-black shrink-0 self-start sm:self-auto">
                  <Skull className="h-3.5 w-3.5" />
                  <span>{t("lethalEncounters", { count: rec.casualtyCount })}</span>
                </div>
              )}
            </div>
          ))}

          {muttThreats.encountered.length === 0 && (
            <div className="col-span-full p-8 text-center text-muted-foreground text-xs font-mono bg-card/60 clip-chamfer-md border border-border">
              {t("noMuttsEncountered")}
            </div>
          )}
        </div>
      )}

      {/* Examples made from the arena description, not mutts of this game */}
      {activeTab === "catalog" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {muttThreats.catalog.map((mutt, idx) => (
            <div
              key={idx}
              className="p-4 clip-chamfer-sm bg-card/80 border border-border space-y-2 hover:border-amber-500/50 transition-colors"
            >
              <h3 className="flex items-center gap-1.5 text-xs font-serif font-black uppercase text-amber-400">
                <Biohazard className="h-4 w-4 shrink-0" aria-hidden="true" />
                {mutt.name}
              </h3>

              <p className="text-xs font-mono text-muted-foreground leading-relaxed">
                {mutt.description}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
