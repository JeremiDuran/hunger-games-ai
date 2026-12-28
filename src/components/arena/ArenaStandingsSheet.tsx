"use client";

import type { ReactNode } from "react";
import { Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GamehubLink, TributeStandings, type TributeStandingsProps } from "./ArenaStandingsCard";

interface ArenaStandingsSheetProps extends TributeStandingsProps {
  hubHref: string;
  /** Stands above the list. */
  children: ReactNode;
}

/** The side column of the arena for screens without room for it, opened from the bottom bar. */
export function ArenaStandingsSheet({ hubHref, children, ...standings }: ArenaStandingsSheetProps) {
  const t = useTranslations("arena.standings");
  const tCommon = useTranslations("common");

  return (
    <Dialog>
      <DialogTrigger className="lg:hidden shrink-0 min-h-11 w-16 px-1 clip-chamfer-xs bg-muted/60 hover:bg-muted border border-border font-mono font-bold text-xs leading-tight text-foreground transition-colors cursor-pointer flex flex-col items-center justify-center">
        <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {t("open", { count: standings.tributes.filter(({ id }) => !standings.fallenIds.includes(id)).length })}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="top-auto bottom-0 left-0 max-h-[85dvh] max-w-none sm:max-w-none translate-x-0 translate-y-0 flex flex-col gap-0 rounded-b-none p-0 data-open:slide-in-from-bottom-10 data-closed:slide-out-to-bottom-10"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 py-1 pl-4 pr-1">
          <DialogTitle className="text-xs font-mono font-bold uppercase text-primary">{t("title")}</DialogTitle>
          <DialogClose render={<Button variant="ghost" className="size-11" />} aria-label={tCommon("close")}>
            <X className="size-5" aria-hidden="true" />
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
          {children}
          <TributeStandings {...standings} />
        </div>
        <div className="shrink-0 border-t border-border/60 p-4">
          <GamehubLink href={hubHref} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
