import { useEffect, useRef } from "react";

interface StoryScrollOptions {
  /** Undefined until the story is on screen. */
  stepId: string | undefined;
  /** The element of the event that the player is reading. Null when they read the step from its start. */
  eventElementId: string | null;
}

/** New events appear below the earlier ones, so the page follows the player: to each new event, or to the top of a step. */
export function useStoryScroll({ stepId, eventElementId }: StoryScrollOptions) {
  const shown = useRef<StoryScrollOptions>({ stepId: undefined, eventElementId: null });

  useEffect(() => {
    const previous = shown.current;
    if (!stepId || (stepId === previous.stepId && eventElementId === previous.eventElementId)) return;
    shown.current = { stepId, eventElementId };

    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const element = eventElementId && document.getElementById(eventElementId);
    if (element) element.scrollIntoView({ behavior, block: "start" });
    // The page already opens at the top.
    else if (previous.stepId && stepId !== previous.stepId) window.scrollTo({ top: 0, behavior });
  }, [stepId, eventElementId]);
}
