"use client";

import React, { useState } from "react";
import {
  Users,
  Trophy,
  Calendar,
  Package,
  ShieldAlert,
  Handshake,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useGameHub } from "@/lib/arena/use-game-hub";
import { BackgroundArenaHolo } from "@/components/setup/backgrounds/BackgroundArenaHolo";
import { GameHubHeader } from "./GameHubHeader";
import { GameHubVictorBanner } from "./GameHubVictorBanner";
import { GameHubTributesRoster } from "./GameHubTributesRoster";
import { GameHubLeaderboards } from "./GameHubLeaderboards";
import { GameHubCalendar } from "./GameHubCalendar";
import { GameHubItemsArsenal } from "./GameHubItemsArsenal";
import { GameHubNpcThreats } from "./GameHubNpcThreats";
import { GameHubAlliancesIntel } from "./GameHubAlliancesIntel";

interface GameHubWorkspaceProps {
  gameId: string;
}

const HUB_TABS = [
  { id: "tributes", icon: Users },
  { id: "leaderboards", icon: Trophy },
  { id: "calendar", icon: Calendar },
  { id: "items", icon: Package },
  { id: "mutts", icon: ShieldAlert },
  { id: "alliances", icon: Handshake },
] as const;

type HubTab = (typeof HUB_TABS)[number]["id"];

export function GameHubWorkspace({ gameId }: GameHubWorkspaceProps) {
  const t = useTranslations("gamehub");
  const [activeTab, setActiveTab] = useState<HubTab>("tributes");

  const {
    isLoading,
    hasLoadError,
    game,
    tributes,
    tributesMap,
    victors,
    leaderboards,
    calendarPhases,
    arenaItems,
    muttThreats,
    alliancesIntel,
    navigationRoutes,
  } = useGameHub(gameId);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground space-y-4">
        <BackgroundArenaHolo />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <h2 className="text-sm font-mono uppercase tracking-widest text-muted-foreground">
            {t("status.connecting")}
          </h2>
        </div>
      </div>
    );
  }

  if (hasLoadError || !game) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground space-y-4 p-4">
        <BackgroundArenaHolo />
        <div className="relative z-10 max-w-md w-full p-6 clip-chamfer-md bg-card/90 border border-destructive/60 text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
          <h2 className="text-lg font-serif font-bold uppercase text-foreground">
            {t("status.errorTitle")}
          </h2>
          <p className="text-xs font-mono text-muted-foreground">
            {t("status.errorBody")}
          </p>
          <Link
            href="/lobby"
            className="inline-block px-4 py-2 clip-chamfer-xs bg-muted hover:bg-muted/80 text-foreground font-mono font-bold text-xs uppercase"
          >
            {t("status.returnLobby")}
          </Link>
        </div>
      </div>
    );
  }

  const isFinished =
    game.status === "finished";

  return (
    <div className="min-h-screen relative flex flex-col bg-background text-foreground transition-colors duration-500 selection:bg-primary selection:text-primary-foreground">
      {/* Visual Arena Holo Grid Background */}
      <BackgroundArenaHolo />

      {/* Top Tactical Broadcast Bar */}
      <GameHubHeader
        gameId={gameId}
        simulationTitle={game.title}
        arenaName={game.arena_name}
        status={game.status}
        liveRoute={navigationRoutes.liveRoute}
        isFinished={isFinished}
        setupRoute={navigationRoutes.setupRoute}
        lobbyRoute={navigationRoutes.lobbyRoute}
      />

      {/* Main Tactical Simulation Dossier */}
      <main
        id="main-content"
        className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 z-20 space-y-8"
      >
        {/* 1. If Game is Finished: Result Shown First */}
        {isFinished && (
          <GameHubVictorBanner
            victors={victors}
            daysEndured={game.current_day}
          />
        )}

        {/* 2. Tactical Navigation Bar Tabs */}
        <nav
          aria-label={t("tabs.ariaLabel")}
          className="-mx-4 sm:mx-0 px-4 sm:px-0 flex sm:flex-wrap items-center gap-2 overflow-x-auto sm:overflow-visible border-b border-border/80 pb-3"
        >
          {HUB_TABS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? "page" : undefined}
              className={`inline-flex shrink-0 min-h-11 items-center gap-2 px-3.5 py-2 clip-chamfer-xs font-mono text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                activeTab === id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card/70 hover:bg-card text-muted-foreground hover:text-foreground border border-border/80"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t(`tabs.${id}`)}</span>
            </button>
          ))}
        </nav>

        {/* 3. Active Tab View Content */}
        <section aria-labelledby="hub-section-heading" className="space-y-6">
          <h2 id="hub-section-heading" className="sr-only">
            {t(`tabs.${activeTab}`)}
          </h2>
          {activeTab === "tributes" && (
            <GameHubTributesRoster
              tributes={tributes}
              tributesMap={tributesMap}
            />
          )}

          {activeTab === "leaderboards" && (
            <GameHubLeaderboards leaderboards={leaderboards} />
          )}

          {activeTab === "calendar" && (
            <GameHubCalendar phases={calendarPhases} />
          )}

          {activeTab === "items" && (
            <GameHubItemsArsenal arenaItems={arenaItems} />
          )}

          {activeTab === "mutts" && (
            <GameHubNpcThreats muttThreats={muttThreats} />
          )}

          {activeTab === "alliances" && (
            <GameHubAlliancesIntel
              alliances={alliancesIntel.entries}
              districtSummaries={alliancesIntel.districtSummaries}
            />
          )}
        </section>
      </main>
    </div>
  );
}
