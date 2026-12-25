"use client";

import React, { useEffect } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Shield, ExternalLink, Loader2, AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLiveArena, type GamePhaseDbRow } from "@/lib/arena/use-live-arena";
import { getFallen } from "@/lib/arena/phase-navigation";
import { LiveArenaHeader } from "./LiveArenaHeader";
import { LivePhaseNavigator } from "./LivePhaseNavigator";
import { LiveArenaBottomBar } from "./LiveArenaBottomBar";
import { ArenaEventCard } from "./ArenaEventCard";
import { FallenCard } from "./FallenCard";
import { ArenaNarratorCard } from "./ArenaNarratorCard";
import { CreditsPauseNotice } from "./CreditsPauseNotice";
import { BackgroundArenaHolo } from "@/components/setup/backgrounds/BackgroundArenaHolo";

interface LiveArenaWorkspaceProps {
  gameId: string;
  initialPhaseId?: string;
  isReplay: boolean;
}

/** Every shortcut would get in the way of typing or of an open dialog. */
const NO_SHORTCUTS_SELECTOR = "input, textarea, select, [contenteditable], [role='dialog']";
/** These already react to Space or Enter themselves. */
const PRESSABLE_SELECTOR = "a, button, summary";

export function LiveArenaWorkspace({ gameId, initialPhaseId, isReplay }: LiveArenaWorkspaceProps) {
  const t = useTranslations("arena");
  const router = useRouter();
  const {
    isLoading,
    hasLoadError,
    game,
    tributes,
    tributesMap,
    steps,
    selectedStep,
    selectedPhase,
    activeLivePhaseId,
    selectedPhaseEvents,
    currentEventIndex,
    narrativesMap,
    pacing,
    isFinished,
    isViewingPastPhase,
    isCurrentEventComplete,
    isCurrentPhaseComplete,
    isStreaming,
    isSimulating,
    hasAdvanceError,
    hasTextsLeft,
    canGoPrevStep,
    canGoNextStep,
    isFallenNext,
    handleRetryNarrative,
    handleNarratorChanged,
    handleNextEvent,
    handleAdvanceSimulation,
    handlePrevStep,
    handleNextStep,
    handleSelectStep,
  } = useLiveArena({ gameId, initialPhaseId, isReplay });

  const resultsHref = `/game/${gameId}/hub`;

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(NO_SHORTCUTS_SELECTOR)) return;

      if (e.key === " " || e.key === "Enter") {
        if (target?.closest(PRESSABLE_SELECTOR)) return;
        e.preventDefault();
        if (isViewingPastPhase || (isCurrentPhaseComplete && isFallenNext)) {
          handleNextStep();
        } else if (isCurrentPhaseComplete && isFinished) {
          router.push(resultsHref);
        } else if (isCurrentPhaseComplete) {
          handleAdvanceSimulation();
        } else if (isCurrentEventComplete && !isStreaming) {
          handleNextEvent();
        }
      } else if (e.key === "ArrowLeft" && canGoPrevStep) {
        e.preventDefault();
        handlePrevStep();
      } else if (e.key === "ArrowRight" && canGoNextStep) {
        e.preventDefault();
        handleNextStep();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    router,
    resultsHref,
    isFinished,
    isViewingPastPhase,
    isCurrentPhaseComplete,
    isCurrentEventComplete,
    isStreaming,
    canGoPrevStep,
    canGoNextStep,
    isFallenNext,
    handleNextEvent,
    handleAdvanceSimulation,
    handlePrevStep,
    handleNextStep,
  ]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground space-y-4">
        <BackgroundArenaHolo />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <h2 className="text-sm font-mono uppercase tracking-widest text-muted-foreground">
            {t("status.connectingTelemetry")}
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
            {t("status.telemetryError")}
          </h2>
          <p className="text-xs font-mono text-muted-foreground">
            {t("status.loadError")}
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

  const getPhaseTitle = ({ phase_type: type, day_number: day }: Pick<GamePhaseDbRow, "phase_type" | "day_number">) => {
    if (type === "bloodbath") return t("feed.openingBloodbath");
    const phase = type === "day" || type === "night" || type === "feast" ? t(`header.phases.${type}`) : t("feed.specialPhase");
    return t("feed.phaseHeading", { day, phase });
  };

  // Visible events in current phase:
  // - In past phases: show all events.
  // - In active live phase: show events up to currentEventIndex!
  const visibleEvents = isViewingPastPhase
    ? selectedPhaseEvents
    : selectedPhaseEvents.slice(0, currentEventIndex + 1);

  return (
    <div className="min-h-screen relative flex flex-col justify-between overflow-x-clip bg-background text-foreground transition-colors duration-500 selection:bg-primary selection:text-primary-foreground">
      {/* Visual Arena Holo Grid Background */}
      <BackgroundArenaHolo />

      {/* Top Broadcast Bar */}
      <LiveArenaHeader
        simulationTitle={game.title}
        arenaName={game.arena_name}
        dayNumber={selectedPhase?.day_number ?? game.current_day}
        phaseType={selectedPhase?.phase_type ?? game.current_phase_type}
        status={game.status}
      />

      {/* Main Tactical Simulation Viewport */}
      <main
        id="main-content"
        className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 z-20 flex flex-col md:flex-row items-start gap-6"
      >
        {/* Left Scrollable Phase Navigator Rail */}
        <LivePhaseNavigator
          steps={steps}
          selectedStepId={selectedStep?.id ?? null}
          activeLivePhaseId={isFinished ? null : activeLivePhaseId}
          onSelectStep={handleSelectStep}
        />

        {/* Central Arena Event Stack (Phase Events Feed) */}
        {selectedStep?.kind === "fallen" ? (
          <div className="flex-1 w-full max-w-3xl mx-auto">
            <FallenCard
              key={selectedStep.id}
              dayNumber={selectedStep.phase.day_number}
              fallen={getFallen(selectedStep.since)}
              tributesMap={tributesMap}
              getPhaseTitle={getPhaseTitle}
              isAnimated={pacing === "cinematic"}
            />
          </div>
        ) : (
        <div className="flex-1 w-full max-w-3xl mx-auto space-y-6">
          {/* Phase Banner / State Header */}
          <div className="flex items-center justify-between px-1">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                {isViewingPastPhase || isFinished ? t("feed.pastPhaseArchive") : t("feed.activePhaseBroadcast")}
              </span>
              <h2 className="text-lg sm:text-xl font-serif font-black uppercase text-foreground">
                {getPhaseTitle(selectedPhase ?? { phase_type: game.current_phase_type, day_number: game.current_day })}
              </h2>
            </div>

            <div className="text-right">
              <span className="text-[10px] font-mono text-muted-foreground uppercase block">
                {t("feed.encounters")}
              </span>
              <span className="text-xs font-mono font-bold text-foreground">
                {visibleEvents.length} / {selectedPhaseEvents.length}
              </span>
            </div>
          </div>

          {/* Render Event Cards */}
          <div className="space-y-6">
            {visibleEvents.map((event, idx) => {
              const narrative = narrativesMap[event.id];
              const isCurrent = !isViewingPastPhase && idx === currentEventIndex;

              return (
                <ArenaEventCard
                  key={event.id}
                  event={event}
                  tributesMap={tributesMap}
                  narrative={narrative}
                  pacing={pacing}
                  isCurrentEvent={isCurrent}
                  pauseNotice={
                    <CreditsPauseNotice
                      gameId={gameId}
                      narrator={game.narrator}
                      onNarratorChanged={handleNarratorChanged}
                      onRetry={handleRetryNarrative}
                    />
                  }
                />
              );
            })}

            {visibleEvents.length === 0 && (
              <div className="p-8 clip-chamfer-md bg-card/60 border border-border text-center space-y-2">
                <p className="text-sm font-mono text-muted-foreground">
                  {t("feed.noEvents")}
                </p>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Right Action Zone: "Go to Gamehub" + Telemetry Counter */}
        <aside className="w-full md:w-64 shrink-0 space-y-4 md:sticky md:top-24">
          {/* Game Hub Navigation Card */}
          <div className="p-4 clip-chamfer-md bg-card/85 border border-border/80 space-y-4 shadow-sm">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-primary text-xs font-mono font-bold uppercase">
                <Shield className="h-3.5 w-3.5" />
                <span>{t("hub.title")}</span>
              </div>
              <p className="text-[11px] font-mono text-muted-foreground">
                {t("hub.desc")}
              </p>
            </div>

            {/* Go to Gamehub CTA */}
            <Link
              href={resultsHref}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 clip-chamfer-xs bg-muted/80 hover:bg-muted text-foreground hover:text-primary border border-border font-mono font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              <span>{t("hub.cta")}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          {hasTextsLeft && (
            <ArenaNarratorCard gameId={gameId} narrator={game.narrator} onChanged={handleNarratorChanged} />
          )}
        </aside>
      </main>

      {hasAdvanceError && (
        <p
          role="alert"
          className="sticky bottom-20 z-50 mx-4 sm:mx-auto mb-3 flex items-center gap-2 px-4 py-2.5 clip-chamfer-xs bg-card border border-destructive/60 text-sm font-mono text-foreground"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          {t("status.advanceError")}
        </p>
      )}

      {/* Bottom Phase Navigation Bar */}
      <LiveArenaBottomBar
        canGoPrevStep={canGoPrevStep}
        canGoNextStep={canGoNextStep}
        isViewingPastPhase={isViewingPastPhase}
        isFallenNext={isFallenNext}
        resultsHref={isFinished ? resultsHref : null}
        isCurrentPhaseComplete={isCurrentPhaseComplete}
        isEventActionReady={isCurrentEventComplete}
        isSimulating={isSimulating}
        isStreaming={isStreaming}
        currentEventNumber={currentEventIndex}
        totalEventsCount={selectedPhaseEvents.length}
        onPrevStep={handlePrevStep}
        onNextStep={handleNextStep}
        onNextEvent={handleNextEvent}
        onAdvanceSimulation={handleAdvanceSimulation}
      />
    </div>
  );
}
