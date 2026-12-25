"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Tables } from "@/types/database";
import { GamePacing } from "@/types/setup";
import type { Narrator } from "@/config/narrators";
import { useAuth } from "@/lib/auth/auth-context";
import { fetchGame, type GameData } from "./fetch-game";
import { getAdjacentPhases } from "./phase-navigation";

export type GameDbRow = Tables<"games">;
export type TributeDbRow = Tables<"tributes">;
export type GamePhaseDbRow = Tables<"game_phases"> & {
  game_phase_events?: Tables<"game_phase_events">[];
};
export type GameEventDbRow = Tables<"game_phase_events">;

export interface EventNarrativeState {
  text: string;
  /**
   * "interrupted": the connection broke off, so the text on screen is not the whole story.
   * "paused": the player has no credits left. The game waits here until there are new ones.
   */
  status: "idle" | "generating" | "streaming" | "complete" | "interrupted" | "paused" | "error";
  /** False for the built-in text that the server sends when the AI cannot write one. */
  isAi: boolean;
}

// Together a little longer than the server needs at most: a first try of 20 seconds without an answer, then one of 45.
const BUSY_RETRY_MS = 2000;
const MAX_BUSY_RETRIES = 35;

interface LiveArenaOptions {
  gameId: string;
  /** Phase to open first. Defaults to the latest one. */
  initialPhaseId?: string;
  /** Opens the first phase, unless `initialPhaseId` is given. */
  isReplay: boolean;
}

export function useLiveArena({ gameId, initialPhaseId, isReplay }: LiveArenaOptions) {
  const { showCreditsLeft } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  const [game, setGame] = useState<GameDbRow | null>(null);
  const [tributes, setTributes] = useState<TributeDbRow[]>([]);
  const [phases, setPhases] = useState<GamePhaseDbRow[]>([]);

  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);
  const [activeLivePhaseId, setActiveLivePhaseId] = useState<string | null>(null);

  // Progress through the latest phase. Earlier phases always show all their events.
  const [currentEventIndex, setCurrentEventIndex] = useState(0);
  const [narrativesMap, setNarrativesMap] = useState<Record<string, EventNarrativeState>>({});
  const [isSimulating, setIsSimulating] = useState(false);
  const [hasAdvanceError, setHasAdvanceError] = useState(false);

  // Active generating event guard to prevent duplicate API requests
  const generatingEventIdRef = useRef<string | null>(null);

  // Tributes lookup map by ID
  const tributesMap = useMemo(() => {
    const map = new Map<string, TributeDbRow>();
    for (const t of tributes) {
      map.set(t.id, t);
    }
    return map;
  }, [tributes]);

  // Selected phase
  const selectedPhase = useMemo(() => {
    return phases.find((p) => p.id === selectedPhaseId) ?? null;
  }, [phases, selectedPhaseId]);

  // Events belonging to the selected phase
  const selectedPhaseEvents = useMemo(() => {
    if (!selectedPhase?.game_phase_events) return [];
    return [...selectedPhase.game_phase_events].sort(
      (a, b) => a.event_order - b.event_order
    );
  }, [selectedPhase]);

  const isViewingPastPhase =
    Boolean(selectedPhaseId && activeLivePhaseId && selectedPhaseId !== activeLivePhaseId);

  const isFinished = game?.status === "finished";

  // Extract pacing from game settings
  const pacing: GamePacing = useMemo(() => {
    const settings = (game?.settings as Record<string, unknown>) ?? {};
    return (settings.pacing as GamePacing) || "cinematic";
  }, [game?.settings]);

  // 1. Load the game
  const showGame = useCallback(
    ({ game, tributes, phases }: GameData, openPhase: "requested" | "latest") => {
      setGame(game);
      setTributes(tributes);
      setPhases(phases);

      // Pre-populate existing cached narratives from database
      const initialNarratives: Record<string, EventNarrativeState> = {};
      for (const p of phases) {
        for (const ev of p.game_phase_events || []) {
          if (ev.narrative_text?.trim()) {
            initialNarratives[ev.id] = { text: ev.narrative_text, status: "complete", isAi: true };
          }
        }
      }
      setNarrativesMap((prev) => ({ ...initialNarratives, ...prev }));

      const latestPhase = phases.at(-1);
      if (!latestPhase) return;
      setActiveLivePhaseId(latestPhase.id);

      const requestedPhase = phases.find((p) => p.id === initialPhaseId) ?? (isReplay ? phases[0] : latestPhase);
      setSelectedPhaseId((openPhase === "latest" ? latestPhase : requestedPhase).id);

      // Continue the latest phase at its first event that has no story yet
      const latestEvents = [...(latestPhase.game_phase_events || [])].sort((a, b) => a.event_order - b.event_order);
      const firstUnfinishedIdx = latestEvents.findIndex((ev) => !ev.narrative_text?.trim());
      setCurrentEventIndex(firstUnfinishedIdx >= 0 ? firstUnfinishedIdx : Math.max(0, latestEvents.length - 1));
    },
    [initialPhaseId, isReplay]
  );

  useEffect(() => {
    fetchGame(gameId)
      .then((data) => showGame(data, "requested"))
      .catch((err) => {
        console.error("[useLiveArena] Load error:", err);
        setHasLoadError(true);
      })
      .finally(() => setIsLoading(false));
  }, [gameId, showGame]);

  // 2. Read the narrative of an individual event. The server writes, streams and saves it.
  const streamEventNarrative = useCallback(
    async (event: GameEventDbRow) => {
      if (generatingEventIdRef.current === event.id) return;
      generatingEventIdRef.current = event.id;

      let isAi = false;
      const showNarrative = (text: string, status: EventNarrativeState["status"]) =>
        setNarrativesMap((prev) => ({ ...prev, [event.id]: { text, status, isAi } }));

      showNarrative("", "generating");
      let text = "";

      try {
        const request = () => fetch(`/api/game/${gameId}/events/${event.id}/narrative`, { method: "POST" });
        let res = await request();
        // 409: another tab is already getting this text, so wait until it is saved.
        for (let attempt = 0; res.status === 409 && attempt < MAX_BUSY_RETRIES; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_MS));
          res = await request();
        }
        if (res.status === 402) {
          showNarrative("", "paused");
          return;
        }
        if (!res.ok || !res.body) {
          throw new Error(`Narrative API failed with status ${res.status}`);
        }

        isAi = !res.headers.get("X-Narrative-Source")?.startsWith("fallback");
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
          text += chunk.value;
          // Instant pacing shows the text only once it is complete.
          if (pacing !== "instant") showNarrative(text, "streaming");
        }

        showNarrative(text.trim(), "complete");
        // Only a text that the AI wrote just now has this header, and it is charged once it is complete.
        const creditsLeft = res.headers.get("X-Credits-Left");
        if (creditsLeft) showCreditsLeft(Number(creditsLeft));
      } catch (err) {
        console.error("[useLiveArena] Narrative generation failed:", err);
        // Keep text that already streamed on screen. It is not saved, so a later view can retry the AI.
        const partialText = text.trim();
        showNarrative(partialText, partialText ? "interrupted" : "error");
      } finally {
        generatingEventIdRef.current = null;
      }
    },
    [gameId, pacing, showCreditsLeft]
  );

  // 3. Auto-kickoff narrative for active live event if missing
  useEffect(() => {
    if (isViewingPastPhase || selectedPhaseEvents.length === 0) return;

    const currentEvent = selectedPhaseEvents[currentEventIndex];
    if (!currentEvent) return;

    const existingState = narrativesMap[currentEvent.id];
    if (
      (!existingState || existingState.status === "idle") &&
      (!currentEvent.narrative_text || currentEvent.narrative_text.trim().length === 0)
    ) {
      streamEventNarrative(currentEvent);
    }
  }, [
    currentEventIndex,
    selectedPhaseEvents,
    isViewingPastPhase,
    narrativesMap,
    streamEventNarrative,
  ]);

  // Current active event state
  const currentEvent = selectedPhaseEvents[currentEventIndex] || null;
  const currentNarrativeState = currentEvent ? narrativesMap[currentEvent.id] : undefined;

  const isCurrentEventComplete = Boolean(
    (currentEvent?.narrative_text && currentEvent.narrative_text.trim().length > 0) ||
      currentNarrativeState?.status === "complete" ||
      currentNarrativeState?.status === "interrupted" ||
      currentNarrativeState?.status === "error"
  );

  const isStreaming = currentNarrativeState?.status === "streaming" || currentNarrativeState?.status === "generating";

  const isCurrentPhaseComplete =
    selectedPhaseEvents.length > 0 &&
    currentEventIndex >= selectedPhaseEvents.length - 1 &&
    isCurrentEventComplete;

  const handleRetryNarrative = useCallback(() => {
    if (currentEvent) streamEventNarrative(currentEvent);
  }, [currentEvent, streamEventNarrative]);

  // The server reads the narrator from the database, so a new one applies to the next text that is asked for.
  const handleNarratorChanged = (narrator: Narrator) => {
    setGame((prev) => prev && { ...prev, narrator });
    if (currentNarrativeState?.status === "paused") handleRetryNarrative();
  };

  const latestPhase = phases.find((phase) => phase.id === activeLivePhaseId);
  const hasTextsLeft =
    !isFinished ||
    Boolean(
      latestPhase?.game_phase_events?.some(
        (event) => !event.narrative_text.trim() && narrativesMap[event.id]?.status !== "complete"
      )
    );

  // 4. Step to Next Event
  const handleNextEvent = useCallback(() => {
    if (!isCurrentEventComplete || isStreaming) return;
    if (currentEventIndex < selectedPhaseEvents.length - 1) {
      setCurrentEventIndex((prev) => prev + 1);
    }
  }, [isCurrentEventComplete, isStreaming, currentEventIndex, selectedPhaseEvents.length]);

  // 5. Advance Simulation to Next Phase
  const handleAdvanceSimulation = useCallback(async () => {
    if (isFinished || isViewingPastPhase || !isCurrentPhaseComplete || isSimulating) return;

    try {
      setIsSimulating(true);
      setHasAdvanceError(false);

      const res = await fetch(`/api/game/${gameId}/phase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      // 409: another tab or an earlier click already played this phase, so load it instead.
      if (!res.ok && res.status !== 409) {
        throw new Error(`Failed to advance round (status ${res.status})`);
      }

      showGame(await fetchGame(gameId), "latest");
    } catch (err) {
      console.error("[useLiveArena] Advance simulation error:", err);
      setHasAdvanceError(true);
    } finally {
      setIsSimulating(false);
    }
  }, [isFinished, isViewingPastPhase, isCurrentPhaseComplete, isSimulating, gameId, showGame]);

  // 6. Navigation between phases
  const { previous, next } = getAdjacentPhases(phases, selectedPhaseId);
  const previousPhaseId = previous?.id ?? null;
  const nextPhaseId = next?.id ?? null;

  const handlePrevPhase = useCallback(() => {
    if (previousPhaseId) setSelectedPhaseId(previousPhaseId);
  }, [previousPhaseId]);

  const handleNextPhase = useCallback(() => {
    if (nextPhaseId) setSelectedPhaseId(nextPhaseId);
  }, [nextPhaseId]);

  const handleSelectPhase = useCallback((phaseId: string) => {
    setSelectedPhaseId(phaseId);
  }, []);

  return {
    isLoading,
    hasLoadError,
    game,
    tributes,
    tributesMap,
    phases,
    selectedPhase,
    selectedPhaseId,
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
    isStreaming,
    isSimulating,
    hasAdvanceError,
    hasTextsLeft,
    canGoPrevPhase: previousPhaseId !== null,
    canGoNextPhase: nextPhaseId !== null,
    handleRetryNarrative,
    handleNarratorChanged,
    handleNextEvent,
    handleAdvanceSimulation,
    handlePrevPhase,
    handleNextPhase,
    handleSelectPhase,
  };
}
