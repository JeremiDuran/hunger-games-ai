"use client";

import React, { useState } from "react";
import { Trophy, Skull, Heart, Brain, Package, Swords, Medal } from "lucide-react";
import { useTranslations } from "next-intl";
import { TributePortrait } from "@/components/tributes/TributePortrait";
import { LeaderboardEntry } from "@/lib/arena/use-game-hub";

const CATEGORIES = [
  { id: "kills", icon: Skull, color: "text-red-400" },
  { id: "survival", icon: Heart, color: "text-emerald-400" },
  { id: "sanity", icon: Brain, color: "text-blue-400" },
  { id: "scavenger", icon: Package, color: "text-amber-400" },
  { id: "combat", icon: Swords, color: "text-purple-400" },
] as const;

type Category = (typeof CATEGORIES)[number]["id"];

interface GameHubLeaderboardsProps {
  leaderboards: Record<Category, LeaderboardEntry[]>;
}

export function GameHubLeaderboards({
  leaderboards,
}: GameHubLeaderboardsProps) {
  const t = useTranslations("gamehub.leaderboards");
  const tGame = useTranslations("game");

  const [activeCategory, setActiveCategory] = useState<Category>("kills");

  const currentList = leaderboards[activeCategory];
  const topThree = currentList.slice(0, 3);
  const remaining = currentList.slice(3);

  // The open tab and the table header already say what is counted.
  const isPercentage = activeCategory === "survival" || activeCategory === "sanity";
  const formatScore = (score: number) => (isPercentage ? `${score}%` : score);

  const getPodiumBadge = (rank: number) => {
    if (rank === 1) {
      return {
        color: "border-amber-400 bg-amber-500/15 text-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.25)]",
        icon: <Trophy className="h-5 w-5 text-amber-400" />,
      };
    }
    if (rank === 2) {
      return {
        color: "border-slate-300 bg-slate-400/15 text-slate-200 shadow-[0_0_12px_rgba(203,213,225,0.2)]",
        icon: <Medal className="h-5 w-5 text-slate-300" />,
      };
    }
    return {
      color: "border-amber-700 bg-amber-800/20 text-amber-600 shadow-[0_0_10px_rgba(180,83,9,0.15)]",
      icon: <Medal className="h-5 w-5 text-amber-700" />,
    };
  };

  return (
    <div className="space-y-6">
      <div className="max-w-full w-fit flex sm:flex-wrap items-center gap-1.5 overflow-x-auto p-1 clip-chamfer-xs bg-muted/60 border border-border">
        {CATEGORIES.map(({ id, icon: Icon, color }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveCategory(id)}
            aria-pressed={activeCategory === id}
            className={`inline-flex shrink-0 min-h-11 md:min-h-0 items-center gap-1.5 px-3 py-1.5 clip-chamfer-xs text-xs font-mono font-bold uppercase transition-colors cursor-pointer ${
              activeCategory === id
                ? "bg-card text-foreground shadow-sm border border-border"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className={`h-3.5 w-3.5 ${color}`} aria-hidden="true" />
            {t(`tabs.${id}`)}
          </button>
        ))}
      </div>

      {/* Wide screens: podium on the left, the rest of the ranking on the right */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* Top 3 Podium Cards */}
        {topThree.length > 0 && (
          <div className="grid shrink-0 grid-cols-1 md:grid-cols-3 xl:w-80 xl:grid-cols-1 gap-4">
            {topThree.map((entry) => {
              const podium = getPodiumBadge(entry.rank);
              const isAlive = entry.tribute.status === "alive";

              return (
                <div
                  key={entry.tribute.id}
                  className={`p-3 md:p-5 xl:p-4 clip-chamfer-md border relative overflow-hidden flex md:flex-col items-center gap-3 xl:gap-2 md:text-center ${podium.color}`}
                >
                  <div className="flex items-center gap-2">
                    {podium.icon}
                    <span className="sr-only md:not-sr-only font-mono font-black text-sm tracking-wider">
                      {t("place", { rank: entry.rank })}
                    </span>
                  </div>

                  <div className="shrink-0 w-12 h-12 md:w-16 md:h-16 rounded-full overflow-hidden border-2 border-current p-0.5 bg-background">
                    <TributePortrait
                      src={entry.tribute.avatarUrl}
                      alt={entry.tribute.name}
                      size={64}
                      className="w-full h-full object-cover rounded-full"
                      fallback={
                        <div className="w-full h-full flex items-center justify-center font-mono font-bold text-sm text-muted-foreground">
                          D{entry.tribute.district}
                        </div>
                      }
                    />
                  </div>

                  <div className="min-w-0 flex-1 md:flex-none">
                    <h3 className="text-sm md:text-base font-serif font-black uppercase text-foreground leading-tight wrap-anywhere">
                      {entry.tribute.name}
                    </h3>
                    <span className="text-xs font-mono text-muted-foreground">
                      {tGame("district", { district: entry.tribute.district })} • {tGame(isAlive ? "alive" : "fallen")}
                    </span>
                  </div>

                  <div className="shrink-0 px-3 py-1 clip-chamfer-xs bg-background/90 border border-current/40 text-sm font-mono font-black text-foreground">
                    {formatScore(entry.score)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Full Rankings Table */}
        <div className="min-w-0 xl:flex-1 border border-border/80 clip-chamfer-sm overflow-x-auto bg-card/85">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-muted/70 border-b border-border text-muted-foreground font-bold uppercase">
              <tr>
                <th className="py-2.5 px-4 w-16 text-center">{t("rank")}</th>
                <th className="py-2.5 px-4">{t("tribute")}</th>
                <th className="hidden sm:table-cell py-2.5 px-4 w-28">{t("district")}</th>
                <th className="hidden sm:table-cell py-2.5 px-4 w-28">{t("status")}</th>
                <th className="py-2.5 px-4 sm:w-36 text-right">{t(`tabs.${activeCategory}`)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {remaining.map((entry) => {
                const isAlive = entry.tribute.status === "alive";

                return (
                  <tr
                    key={entry.tribute.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="py-2.5 px-4 text-center font-bold text-muted-foreground">
                      #{entry.rank}
                    </td>
                    <td className="py-2.5 px-4 font-serif font-bold uppercase text-foreground">
                      {entry.tribute.name}
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-4 text-muted-foreground">
                      {tGame("district", { district: entry.tribute.district })}
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 clip-chamfer-xs text-xs font-bold uppercase ${
                          isAlive
                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/40"
                            : "bg-red-500/15 text-red-400 border border-red-500/40"
                        }`}
                      >
                        {tGame(isAlive ? "alive" : "fallen")}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-black text-primary">
                      {formatScore(entry.score)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {currentList.length === 0 && (
            <div className="p-8 text-center text-muted-foreground text-xs font-mono">
              {t("empty")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
