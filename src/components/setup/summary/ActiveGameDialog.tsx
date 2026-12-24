"use client";

import { useTranslations } from "next-intl";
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
import { Link } from "@/i18n/navigation";

interface ActiveGameDialogProps {
  /** The guest's unfinished game. Null while the dialog is closed. */
  gameId: string | null;
  onClose: () => void;
  onReplace: () => void;
}

/** Guests keep one unfinished game, so a new one needs their choice first. */
export function ActiveGameDialog({ gameId, onClose, onReplace }: ActiveGameDialogProps) {
  const t = useTranslations("setup.summary.activeGame");

  return (
    <AlertDialog open={gameId !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("description")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11 px-4">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 px-4" onClick={onReplace}>
            {t("replace")}
          </AlertDialogAction>
          <AlertDialogAction
            className="min-h-11 px-4"
            nativeButton={false}
            render={<Link href={`/game/${gameId}`} />}
          >
            {t("continue")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
