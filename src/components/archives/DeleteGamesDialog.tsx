"use client";

import { useTranslations } from "next-intl";
import { deleteGames } from "@/app/[locale]/archives/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/toast";
import type { ArchivedGame } from "@/lib/dal/archives";
import { useArchiveAction } from "./use-archive-action";

interface DeleteGamesDialogProps {
  /** At least one. Kept after closing, so the text does not change while the dialog fades out. */
  games: ArchivedGame[];
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onDeleted: () => void;
  /** Where keyboard focus goes on closing. `true` returns to the button that opened the dialog. */
  finalFocus: () => HTMLElement | null | true;
}

export function DeleteGamesDialog({ games, isOpen, onOpenChange, onDeleted, finalFocus }: DeleteGamesDialogProps) {
  const t = useTranslations("archives");
  const { isPending, run } = useArchiveAction();

  const handleDelete = () =>
    run(
      () => deleteGames({ gameIds: games.map((game) => game.id) }),
      (count) => {
        toast.add({ type: "success", title: t("done.delete", { count }) });
        onDeleted();
      }
    );

  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent finalFocus={finalFocus} aria-busy={isPending}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            {t("delete.title", { count: games.length, title: games[0].title })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("delete.description", { count: games.length })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11 px-4">{t("delete.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 px-4" disabled={isPending} onClick={handleDelete}>
            {t("actions.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
