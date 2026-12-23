"use client";

import { useId, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Award,
  Circle,
  LayoutDashboard,
  MoreVertical,
  Pencil,
  Play,
  Radio,
  Repeat2,
  RotateCcw,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { setFavorite } from "@/app/[locale]/archives/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "@/i18n/navigation";
import { trashDaysLeft } from "@/lib/archives/trash";
import type { ArchivedGame } from "@/lib/dal/archives";
import type { GameMove } from "@/lib/schemas/archives";
import { cn } from "@/lib/utils";
import { RenameGameDialog } from "./RenameGameDialog";
import { useArchiveAction } from "./use-archive-action";

const STATUS_ICONS: Record<ArchivedGame["status"], LucideIcon> = {
  setup: Circle,
  in_progress: Radio,
  finished: Award,
};

const MENU_ITEM_CLASS = "min-h-11 gap-2 px-3";

interface ArchiveCardProps {
  game: ArchivedGame;
  now: Date;
  isSelected: boolean;
  isMoving: boolean;
  onSelect: (isSelected: boolean) => void;
  onMove: (move: GameMove) => void;
  onDelete: () => void;
  /** Called when removing the star also removes the card from the list. */
  onUnfavorite?: () => void;
}

export function ArchiveCard({
  game,
  now,
  isSelected,
  isMoving,
  onSelect,
  onMove,
  onDelete,
  onUnfavorite,
}: ArchiveCardProps) {
  const t = useTranslations("archives");
  const format = useFormatter();
  const titleId = useId();
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const { isPending: isSavingFavorite, run } = useArchiveAction();

  const { title, victors } = game;
  const deletedAt = game.deletedAt && new Date(game.deletedAt);
  const isFinished = game.status === "finished";
  const StatusIcon = STATUS_ICONS[game.status];
  const lastPlayedAt = new Date(game.lastPlayedAt);

  const toggleFavorite = () => {
    if (isSavingFavorite) return;
    const isFavorite = !game.isFavorite;
    run(
      () => setFavorite({ gameId: game.id, isFavorite }),
      () => {
        if (!isFavorite) onUnfavorite?.();
      }
    );
  };

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "flex h-full flex-col gap-4 rounded-lg border bg-card/90 p-4 @sm:p-5",
        isSelected ? "border-primary" : "border-border/50"
      )}
    >
      <div className="flex items-center gap-3">
        <Checkbox
          checked={isSelected}
          onCheckedChange={onSelect}
          aria-label={t("selection.selectGame", { title })}
          className="size-5 border-muted-foreground after:-inset-3"
        />
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase",
            isFinished ? "text-muted-foreground" : "text-primary"
          )}
        >
          <StatusIcon className="size-3.5" aria-hidden="true" />
          {t(`status.${game.status}`)}
        </span>

        {!deletedAt && (
          <div className="ml-auto flex">
            <Button
              variant="ghost"
              className="size-11"
              aria-label={t(game.isFavorite ? "card.removeFavorite" : "card.addFavorite", { title })}
              aria-busy={isSavingFavorite}
              onClick={toggleFavorite}
            >
              <Star className={cn("size-5", game.isFavorite && "fill-primary text-primary")} aria-hidden="true" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                ref={menuTriggerRef}
                render={<Button variant="ghost" className="size-11" />}
                aria-label={t("card.moreActions", { title })}
              >
                <MoreVertical className="size-5" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    className={MENU_ITEM_CLASS}
                    render={<Link href={`/setup?from=${game.id}`} />}
                    nativeButton={false}
                  >
                    <Repeat2 aria-hidden="true" />
                    {t("actions.rematch")}
                  </DropdownMenuItem>
                  <DropdownMenuItem className={MENU_ITEM_CLASS} onClick={() => setIsRenaming(true)}>
                    <Pencil aria-hidden="true" />
                    {t("actions.rename")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={MENU_ITEM_CLASS}
                    disabled={isMoving}
                    onClick={() => onMove(game.isArchived ? "unarchive" : "archive")}
                  >
                    {game.isArchived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
                    {t(game.isArchived ? "actions.unarchive" : "actions.archive")}
                  </DropdownMenuItem>
                  <DropdownMenuItem className={MENU_ITEM_CLASS} disabled={isMoving} onClick={() => onMove("trash")}>
                    <Trash2 aria-hidden="true" />
                    {t("actions.trash")}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <div className="min-w-0">
        <h3 id={titleId} className="font-serif text-lg font-bold leading-tight wrap-anywhere">
          {title}
        </h3>
        <p className="mt-1 text-sm font-mono text-primary wrap-anywhere">{game.arenaName}</p>
        {game.rematchOf && (
          <Link
            href={`/game/${game.rematchOf.id}/hub`}
            className="mt-1 inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground wrap-anywhere"
          >
            {t("card.rematchOf", { title: game.rematchOf.title })}
          </Link>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm @xs:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">{t("card.day")}</dt>
          <dd className="font-mono font-bold">{format.number(game.currentDay)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("card.alive")}</dt>
          <dd className="font-mono font-bold">
            {t("card.aliveOf", { alive: game.aliveCount, total: game.tributeCount })}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("card.lastPlayed")}</dt>
          <dd className="font-mono font-bold">
            <time dateTime={game.lastPlayedAt} title={format.dateTime(lastPlayedAt, { dateStyle: "medium" })}>
              {format.relativeTime(lastPlayedAt, now)}
            </time>
          </dd>
        </div>
        {isFinished && (
          <div className="col-span-full">
            <dt className="text-xs text-muted-foreground">{t("card.victors", { count: Math.max(1, victors.length) })}</dt>
            <dd className="font-bold wrap-anywhere">
              {victors.length > 0
                ? format.list(victors.map(({ name, district }) => t("card.victor", { name, district })))
                : t("card.noVictor")}
            </dd>
          </div>
        )}
        {deletedAt && (
          <div className="col-span-full">
            <dt className="text-xs text-muted-foreground">{t("card.timeLeft")}</dt>
            <dd className="font-mono font-bold">{t("card.daysLeft", { days: trashDaysLeft(deletedAt, now) })}</dd>
          </div>
        )}
      </dl>

      <div className="mt-auto flex flex-wrap gap-2">
        {deletedAt ? (
          <>
            <Button
              variant="outline"
              className="min-h-11 flex-1"
              aria-describedby={titleId}
              disabled={isMoving}
              onClick={() => onMove("restore")}
            >
              <ArchiveRestore data-icon="inline-start" aria-hidden="true" />
              {t("actions.restore")}
            </Button>
            <Button
              variant="destructive"
              className="min-h-11 flex-1"
              aria-describedby={titleId}
              disabled={isMoving}
              onClick={onDelete}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {t("actions.delete")}
            </Button>
          </>
        ) : (
          <>
            <Link
              href={isFinished ? `/game/${game.id}?replay=1` : `/game/${game.id}`}
              aria-describedby={titleId}
              className={cn(buttonVariants(), "min-h-11 flex-1")}
            >
              {isFinished ? (
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
              ) : (
                <Play data-icon="inline-start" aria-hidden="true" />
              )}
              {t(isFinished ? "card.replay" : "card.resume")}
            </Link>
            <Link
              href={`/game/${game.id}/hub`}
              aria-describedby={titleId}
              className={cn(buttonVariants({ variant: "outline" }), "min-h-11 flex-1")}
            >
              <LayoutDashboard data-icon="inline-start" aria-hidden="true" />
              {t("card.openHub")}
            </Link>
          </>
        )}
      </div>

      <RenameGameDialog
        gameId={game.id}
        title={title}
        isOpen={isRenaming}
        onOpenChange={setIsRenaming}
        returnFocusRef={menuTriggerRef}
      />
    </article>
  );
}
