"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { NarratorPicker } from "@/components/narrator/NarratorPicker";
import type { Narrator } from "@/config/narrators";
import { useNarratorChange } from "@/lib/arena/use-narrator-change";

interface ArenaNarratorCardProps {
  gameId: string;
  narrator: Narrator;
  onChanged: (narrator: Narrator) => void;
}

/** Changes who writes the rest of the story. It starts closed, to leave the room to the standings. */
export function ArenaNarratorCard({ gameId, narrator, onChanged }: ArenaNarratorCardProps) {
  const t = useTranslations("arena.narrator");
  const tNarrator = useTranslations("narrator");
  const headingId = useId();
  const { change, pendingNarrator } = useNarratorChange(gameId, onChanged);

  return (
    <details className="group shrink-0 clip-chamfer-md bg-card/85 border border-border/80 shadow-sm">
      <summary className="flex min-h-11 items-center gap-3 px-4 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        <span className="min-w-0 flex-1">
          <span id={headingId} className="block text-xs font-mono font-bold uppercase text-primary">
            {t("title")}
          </span>
          <span className="block text-sm font-serif font-bold text-foreground">
            {tNarrator(`${pendingNarrator ?? narrator}.name`)}
          </span>
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="px-4 pb-4 space-y-3">
        <p className="text-xs font-mono text-muted-foreground">{t("description")}</p>
        <NarratorPicker value={pendingNarrator ?? narrator} onChange={change} labelledBy={headingId} />
      </div>
    </details>
  );
}
