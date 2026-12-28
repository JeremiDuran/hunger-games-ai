"use client";

import React, { type ReactNode } from "react";
import { ArrowLeft, ArrowRight, FastForward, Loader2, RotateCcw, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

interface LiveArenaBottomBarProps {
  canGoPrevStep: boolean;
  canGoNextStep: boolean;
  isViewingPastPhase: boolean;
  /** The next step shows the fallen, not a phase. */
  isFallenNext: boolean;
  /** Set only for a finished game, which has no next round to simulate. */
  resultsHref: string | null;
  isCurrentPhaseComplete: boolean;
  isEventActionReady: boolean;
  /** The current event has no text. The next one has to wait until a new try works. */
  hasNarrativeError: boolean;
  isSimulating: boolean;
  isStreaming: boolean;
  currentEventNumber: number;
  totalEventsCount: number;
  /** Opens the standings where the page has no side column for them. */
  standingsSheet: ReactNode;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNextEvent: () => void;
  onRetryNarrative: () => void;
  onAdvanceSimulation: () => void;
}

export function LiveArenaBottomBar({
  canGoPrevStep,
  canGoNextStep,
  isViewingPastPhase,
  isFallenNext,
  resultsHref,
  isCurrentPhaseComplete,
  isEventActionReady,
  hasNarrativeError,
  isSimulating,
  isStreaming,
  currentEventNumber,
  totalEventsCount,
  standingsSheet,
  onPrevStep,
  onNextStep,
  onNextEvent,
  onRetryNarrative,
  onAdvanceSimulation,
}: LiveArenaBottomBarProps) {
  const t = useTranslations("arena.bottomBar");
  const tCommon = useTranslations("common");

  return (
    <div className="sticky bottom-0 z-30 w-full bg-card/95 backdrop-blur-md border-t border-border/80 px-4 py-2 sm:py-3 shadow-[0_-5px_25px_rgba(0,0,0,0.5)]">
      <div className="max-w-4xl mx-auto flex sm:grid sm:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
        {/* Previous Phase Button */}
        <button
          type="button"
          onClick={onPrevStep}
          disabled={!canGoPrevStep || isSimulating}
          className="shrink-0 justify-self-start min-h-11 px-3.5 sm:px-4 py-2.5 clip-chamfer-xs bg-muted/60 hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed border border-border font-mono font-bold text-xs sm:text-sm uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t("prevPhase")}</span>
        </button>

        {/* Central Action Zone */}
        <div className="flex min-w-0 flex-1 sm:flex-none items-center gap-2 *:min-h-11 *:w-full *:justify-center sm:*:w-auto">
          {isViewingPastPhase || (isCurrentPhaseComplete && isFallenNext) ? (
            /* Steps through what is already played */
            <button
              type="button"
              onClick={onNextStep}
              disabled={!canGoNextStep}
              className="px-3 sm:px-6 py-2.5 clip-chamfer-xs bg-primary text-black font-mono font-bold text-xs sm:text-sm uppercase tracking-wider transition-all hover:brightness-110 active:translate-y-0.5 cursor-pointer flex items-center gap-2 shadow-[0_0_15px_var(--theme-glow)]"
            >
              <span>{isFallenNext ? t("showFallen") : t("nextPhase")}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : hasNarrativeError ? (
            <button
              type="button"
              onClick={onRetryNarrative}
              className="px-3 sm:px-8 py-2.5 sm:py-3 clip-chamfer-xs bg-primary text-black font-mono font-black text-xs sm:text-sm uppercase tracking-wider transition-all hover:brightness-115 active:translate-y-0.5 cursor-pointer shadow-[0_0_25px_var(--theme-glow)] flex items-center gap-2.5"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{tCommon("retry")}</span>
            </button>
          ) : !isCurrentPhaseComplete ? (
            /* Live Phase Event-by-Event Stepper */
            <button
              type="button"
              onClick={onNextEvent}
              disabled={!isEventActionReady || isSimulating || isStreaming}
              className={`px-3 sm:px-8 py-2.5 sm:py-3 clip-chamfer-xs font-mono font-black text-xs sm:text-sm uppercase tracking-wider transition-all flex items-center gap-2.5 ${
                isEventActionReady && !isStreaming && !isSimulating
                  ? "bg-primary text-black hover:brightness-115 active:translate-y-0.5 cursor-pointer shadow-[0_0_25px_var(--theme-glow)]"
                  : "bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-60"
              }`}
            >
              {isStreaming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>{t("streamingNarrative")}</span>
                </>
              ) : (
                <>
                  <span>
                    {t("nextEvent", {
                      current: Math.min(currentEventNumber + 1, totalEventsCount),
                      total: totalEventsCount,
                    })}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          ) : resultsHref ? (
            <Link
              href={resultsHref}
              className="px-3 sm:px-8 py-2.5 sm:py-3 clip-chamfer-xs bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-black font-mono font-black text-xs sm:text-sm uppercase tracking-wider transition-all flex items-center gap-2"
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              <span>{t("viewResults")}</span>
            </Link>
          ) : (
            /* All events completed in active phase -> play the next phase */
            <button
              type="button"
              onClick={onAdvanceSimulation}
              disabled={isSimulating}
              className="px-3 sm:px-8 py-2.5 sm:py-3 clip-chamfer-xs bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-black font-mono font-black text-xs sm:text-sm uppercase tracking-wider shadow-[0_0_30px_rgba(245,158,11,0.4)] hover:brightness-110 active:translate-y-0.5 transition-all cursor-pointer flex items-center gap-2"
            >
              {isSimulating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t("simulatingNextRound")}</span>
                </>
              ) : (
                <>
                  <FastForward className="hidden sm:block h-4 w-4 fill-black" />
                  <span>{t("nextPhase")}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          )}
        </div>

        <div className="justify-self-end">{standingsSheet}</div>
      </div>
    </div>
  );
}
