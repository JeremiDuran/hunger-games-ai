"use client";

import React, { useEffect } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Loader2, AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { getSortedEvents, useLiveArena } from "@/lib/arena/use-live-arena";
import { getFallen, getStandings } from "@/lib/arena/phase-navigation";
import { usePhaseTitle } from "@/lib/arena/use-phase-title";
import { useStoryScroll } from "@/lib/arena/use-story-scroll";
import { LiveArenaHeader } from "./LiveArenaHeader";
import { LivePhaseNavigator } from "./LivePhaseNavigator";
import { LiveArenaBottomBar } from "./LiveArenaBottomBar";
import { ArenaEventCard, getEventElementId } from "./ArenaEventCard";
import { FallenCard } from "./FallenCard";
import { ArenaNarratorCard } from "./ArenaNarratorCard";
import { ArenaStandingsCard } from "./ArenaStandingsCard";
import { ArenaStandingsSheet } from "./ArenaStandingsSheet";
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
  const getPhaseTitle = usePhaseTitle();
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
    currentEvent,
    narrativesMap,
    pacing,
    isFinished,
    isViewingPastPhase,
    isCurrentEventComplete,
    isCurrentPhaseComplete,
    hasNarrativeError,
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

  useStoryScroll({
    stepId: isLoading ? undefined : selectedStep?.id,
    // A game that is fully told is read again from the start of the phase.
    eventElementId:
      selectedPhase && !isViewingPastPhase && hasTextsLeft && currentEvent && currentEventIndex > 0
        ? getEventElementId(currentEvent.id)
        : null,
  });

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(NO_SHORTCUTS_SELECTOR)) return;

      if (e.key === " " || e.key === "Enter") {
        if (target?.closest(PRESSABLE_SELECTOR)) return;
        e.preventDefault();
        // A key that is held down is one request, not one for every event of the phase.
        if (e.repeat) return;
        if (isViewingPastPhase || (isCurrentPhaseComplete && isFallenNext)) {
          handleNextStep();
        } else if (hasNarrativeError) {
          handleRetryNarrative();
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
    hasNarrativeError,
    isStreaming,
    canGoPrevStep,
    canGoNextStep,
    isFallenNext,
    handleRetryNarrative,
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

  // Visible events in current phase:
  // - In past phases: show all events.
  // - In active live phase: show events up to currentEventIndex!
  const visibleEvents = isViewingPastPhase
    ? selectedPhaseEvents
    : selectedPhaseEvents.slice(0, currentEventIndex + 1);

  const phases = steps.flatMap((step) => (step.kind === "phase" ? [step.phase] : []));
  const earlierPhases = phases.slice(0, phases.findIndex(({ id }) => id === selectedPhase?.id));
  const standings = {
    tributes,
    ...getStandings([...earlierPhases.flatMap((phase) => getSortedEvents(phase)), ...visibleEvents]),
  };
  const narratorCard = hasTextsLeft && (
    <ArenaNarratorCard gameId={gameId} narrator={game.narrator} onChanged={handleNarratorChanged} />
  );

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
        className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 z-20 flex flex-col md:flex-row items-start gap-4 sm:gap-6"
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
          <div className="flex-1 min-w-0 w-full max-w-3xl mx-auto">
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
        <div className="flex-1 min-w-0 w-full max-w-3xl mx-auto space-y-4 sm:space-y-6">
          {/* Phase Banner / State Header */}
          <div className="px-1">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
              {isViewingPastPhase || isFinished ? t("feed.pastPhaseArchive") : t("feed.activePhaseBroadcast")}
            </span>
            <h2 className="text-lg sm:text-xl font-serif font-black uppercase text-foreground">
              {getPhaseTitle(selectedPhase ?? { phase_type: game.current_phase_type, day_number: game.current_day })}
            </h2>
          </div>

          {/* Render Event Cards */}
          <div className="space-y-4 sm:space-y-6">
            {visibleEvents.map((event, idx) => {
              const narrative = narrativesMap[event.id];
              const isCurrent = !isViewingPastPhase && idx === currentEventIndex;

              return (
                <div
                  key={event.id}
                  // As tall as the screen between the bars, so that a new event can scroll to the top and its text has room to grow.
                  className={isCurrent && idx > 0 ? "max-lg:min-h-[calc(100svh-10rem)]" : undefined}
                >
                  <ArenaEventCard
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
                </div>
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

        {/* In a sheet of the bottom bar until there is room for three columns. It scrolls when a short screen cannot fit it. */}
        <aside className="hidden lg:flex lg:w-64 xl:w-80 shrink-0 flex-col gap-4 sticky top-24 max-h-[calc(100dvh-11.5rem)] overflow-y-auto">
          <ArenaStandingsCard {...standings} hubHref={resultsHref} />
          {narratorCard}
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
        hasNarrativeError={hasNarrativeError}
        isSimulating={isSimulating}
        isStreaming={isStreaming}
        currentEventNumber={currentEventIndex}
        totalEventsCount={selectedPhaseEvents.length}
        standingsSheet={
          <ArenaStandingsSheet {...standings} hubHref={resultsHref}>
            {narratorCard}
          </ArenaStandingsSheet>
        }
        onPrevStep={handlePrevStep}
        onNextStep={handleNextStep}
        onNextEvent={handleNextEvent}
        onRetryNarrative={handleRetryNarrative}
        onAdvanceSimulation={handleAdvanceSimulation}
      />
    </div>
  );
}
