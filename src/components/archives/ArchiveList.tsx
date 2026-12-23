"use client";

import { useId, useRef, useState } from "react";
import { Archive, ArchiveRestore, Trash2, X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { moveGames } from "@/app/[locale]/archives/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import type { ArchivedGame } from "@/lib/dal/archives";
import type { ArchiveView, GameMove } from "@/lib/schemas/archives";
import { ArchiveCard } from "./ArchiveCard";
import { useArchiveAction } from "./use-archive-action";

const MOVE_ICONS: Record<GameMove, LucideIcon> = {
  archive: Archive,
  unarchive: ArchiveRestore,
  trash: Trash2,
  restore: ArchiveRestore,
};

function movesFor(view: ArchiveView): GameMove[] {
  if (view === "trash") return ["restore"];
  return view === "archived" ? ["unarchive", "trash"] : ["archive", "trash"];
}

interface ArchiveListProps {
  games: ArchivedGame[];
  view: ArchiveView;
  now: Date;
}

export function ArchiveList({ games, view, now }: ArchiveListProps) {
  const t = useTranslations("archives");
  const { isPending, run } = useArchiveAction();
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(new Set());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const selectAllId = useId();

  // Games can leave the list after an action, so only count the ones still on screen.
  const selectedIds = games.filter((game) => checkedIds.has(game.id)).map((game) => game.id);

  const toggle = (gameId: string, isChecked: boolean) => {
    const next = new Set(checkedIds);
    if (isChecked) next.add(gameId);
    else next.delete(gameId);
    setCheckedIds(next);
  };

  // The button that was pressed may be gone, so keep keyboard focus inside the list.
  const focusList = () => headingRef.current?.focus();

  const move = (gameIds: string[], gameMove: GameMove) =>
    run(
      () => moveGames({ gameIds, move: gameMove }),
      (count) => {
        setCheckedIds(new Set());
        toast.add({ type: "success", title: t(`done.${gameMove}`, { count }) });
        focusList();
      }
    );

  return (
    <section aria-busy={isPending} className="flex flex-col gap-4">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        {t("list.heading")}
      </h2>

      <div className="sticky top-2 z-30 flex min-h-15 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border/60 bg-card px-4 py-2">
        <div className="flex min-h-11 items-center gap-3">
          <Checkbox
            id={selectAllId}
            checked={selectedIds.length === games.length}
            indeterminate={selectedIds.length > 0 && selectedIds.length < games.length}
            onCheckedChange={(isChecked) => setCheckedIds(new Set(isChecked ? games.map((game) => game.id) : []))}
            className="size-5 border-muted-foreground after:-inset-3"
          />
          <label htmlFor={selectAllId} className="py-2 text-sm">
            {t("selection.selectAll")}
          </label>
        </div>

        <div className="flex items-center">
          <p role="status" className="text-sm font-mono text-primary">
            {selectedIds.length > 0 && t("selection.count", { count: selectedIds.length })}
          </p>
          {selectedIds.length > 0 && (
            <Button
              variant="ghost"
              className="size-11"
              aria-label={t("selection.clear")}
              onClick={() => {
                setCheckedIds(new Set());
                focusList();
              }}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {movesFor(view).map((gameMove) => {
              const Icon = MOVE_ICONS[gameMove];
              return (
                <Button
                  key={gameMove}
                  variant="outline"
                  className="min-h-11 px-3"
                  disabled={isPending}
                  onClick={() => move(selectedIds, gameMove)}
                >
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  {t(`actions.${gameMove}`)}
                </Button>
              );
            })}
          </div>
        )}
      </div>

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {games.map((game) => (
          <li key={game.id} className="@container">
            <ArchiveCard
              game={game}
              now={now}
              isTrashed={view === "trash"}
              isSelected={checkedIds.has(game.id)}
              isMoving={isPending}
              onSelect={(isChecked) => toggle(game.id, isChecked)}
              onMove={(gameMove) => move([game.id], gameMove)}
              onUnfavorite={view === "favorites" ? focusList : undefined}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
