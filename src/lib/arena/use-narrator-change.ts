"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { changeNarrator, type ChangeNarratorResult } from "@/app/[locale]/game/[id]/actions";
import type { Narrator } from "@/config/narrators";
import { useServerAction } from "@/lib/use-server-action";

type ChangeNarratorError = Extract<ChangeNarratorResult, { ok: false }>["error"];

/** Saves another narrator for a running game. `pendingNarrator` is the new choice until the server has saved it. */
export function useNarratorChange(gameId: string, onChanged: (narrator: Narrator) => void) {
  const t = useTranslations("arena.narrator");
  const { isPending, run } = useServerAction<ChangeNarratorError>(() => t("changeError"));
  const [target, setTarget] = useState<Narrator | null>(null);

  const change = (narrator: Narrator) => {
    if (isPending) return;
    setTarget(narrator);
    run(
      () => changeNarrator({ gameId, narrator }),
      () => onChanged(narrator)
    );
  };

  return { change, pendingNarrator: isPending ? target : null };
}
