"use client";

import React from "react";
import { Link } from "@/i18n/navigation";
import { Coins, Sun, Moon, UtensilsCrossed, Flame, ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePhaseTitle } from "@/lib/arena/use-phase-title";
import { useAuth } from "@/lib/auth/auth-context";

interface LiveArenaHeaderProps {
  simulationTitle: string;
  arenaName: string;
  dayNumber: number;
  phaseType: string;
  status: string;
}

export function LiveArenaHeader({
  simulationTitle,
  arenaName,
  dayNumber,
  phaseType,
  status,
}: LiveArenaHeaderProps) {
  const t = useTranslations("arena.header");
  const tCommon = useTranslations("common");
  const getPhaseTitle = usePhaseTitle();
  const { viewer } = useAuth();

  const getPhaseBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case "bloodbath":
        return {
          icon: <Flame className="h-3.5 w-3.5 text-red-500 fill-red-500" />,
          className: "bg-red-500/15 border-red-500/50 text-red-400 shadow-[0_0_12px_rgba(239,68,68,0.25)]",
        };
      case "night":
        return {
          icon: <Moon className="h-3.5 w-3.5 text-blue-400 fill-blue-400/50" />,
          className: "bg-blue-500/15 border-blue-500/50 text-blue-300 shadow-[0_0_12px_rgba(59,130,246,0.25)]",
        };
      case "feast":
        return {
          icon: <UtensilsCrossed className="h-3.5 w-3.5 text-yellow-400" />,
          className: "bg-yellow-500/15 border-yellow-500/50 text-yellow-300 shadow-[0_0_12px_rgba(234,179,8,0.25)]",
        };
      case "day":
      default:
        return {
          icon: <Sun className="h-3.5 w-3.5 text-amber-400" />,
          className: "bg-amber-500/15 border-amber-500/50 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]",
        };
    }
  };

  const badge = getPhaseBadge(phaseType);

  return (
    <header className="w-full bg-card/85 backdrop-blur-md border-b border-border/80 px-4 sm:px-6 py-2 sm:py-4 sticky top-0 z-30 shadow-sm">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 sm:gap-4">
        {/* Left Column: Return to Lobby + Simulation Title + Arena Codename */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/lobby"
            aria-label={t("backToLobby")}
            className="h-11 w-11 rounded-full bg-muted/60 hover:bg-muted border border-border flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="line-clamp-2 sm:line-clamp-none wrap-anywhere text-sm sm:text-lg md:text-xl font-serif font-black tracking-wider uppercase text-foreground leading-tight">
                {simulationTitle}
              </h1>
              {status === "finished" && (
                <span className="hidden sm:inline px-2 py-0.5 clip-chamfer-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-bold uppercase">
                  {t("concluded")}
                </span>
              )}
            </div>
            <p className="truncate text-xs font-mono text-primary font-medium tracking-wide">
              {arenaName}
            </p>
          </div>
        </div>

        {/* Right Column: Credits + Phase Badge. On a phone the heading above the events names the phase. */}
        <div className="flex shrink-0 items-center justify-end gap-2.5">
          {viewer?.credits && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 clip-chamfer-xs bg-background/90 border border-border text-foreground font-mono font-bold text-xs sm:text-sm">
              <Coins className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span className="sm:hidden" aria-hidden="true">
                {viewer.credits.available}
              </span>
              <span className="sr-only sm:not-sr-only">{tCommon("credits", { count: viewer.credits.available })}</span>
            </div>
          )}

          {/* Phase Badge */}
          <div
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 clip-chamfer-xs border text-xs sm:text-sm font-mono font-bold uppercase tracking-wider ${badge.className}`}
          >
            {badge.icon}
            <span>{getPhaseTitle({ phase_type: phaseType, day_number: dayNumber })}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
