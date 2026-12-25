"use client";

import { useTranslations } from "next-intl";
import { NarratorPicker } from "@/components/narrator/NarratorPicker";
import type { Narrator } from "@/config/narrators";
import { useNarratorChange } from "@/lib/arena/use-narrator-change";

interface ArenaNarratorCardProps {
  gameId: string;
  narrator: Narrator;
  onChanged: (narrator: Narrator) => void;
}

/** Changes who writes the rest of the story. */
export function ArenaNarratorCard({ gameId, narrator, onChanged }: ArenaNarratorCardProps) {
  const t = useTranslations("arena.narrator");
  const { change, pendingNarrator } = useNarratorChange(gameId, onChanged);

  return (
    <section className="p-4 clip-chamfer-md bg-card/85 border border-border/80 space-y-3 shadow-sm">
      <div className="space-y-1">
        <h2 id="arena-narrator-heading" className="text-xs font-mono font-bold uppercase text-primary">
          {t("title")}
        </h2>
        <p className="text-xs font-mono text-muted-foreground">{t("description")}</p>
      </div>
      <NarratorPicker value={pendingNarrator ?? narrator} onChange={change} labelledBy="arena-narrator-heading" />
    </section>
  );
}
