"use client";

import { useId, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { renameGame } from "@/app/[locale]/archives/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { renameGameSchema } from "@/lib/schemas/archives";
import { SIMULATION_TITLE_LENGTH } from "@/lib/schemas/setup";
import { useArchiveAction } from "./use-archive-action";

interface RenameGameDialogProps {
  gameId: string;
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

export function RenameGameDialog({ gameId, title, isOpen, onOpenChange, returnFocusRef }: RenameGameDialogProps) {
  const t = useTranslations("archives.rename");
  const tDone = useTranslations("archives.done");
  const { isPending, run } = useArchiveAction();
  const [isInvalid, setIsInvalid] = useState(false);
  const inputId = useId();
  const errorId = useId();

  const handleOpenChange = (open: boolean) => {
    setIsInvalid(false);
    onOpenChange(open);
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = renameGameSchema.safeParse({ gameId, title: new FormData(event.currentTarget).get("title") });
    setIsInvalid(!parsed.success);
    if (!parsed.success) return;

    run(
      () => renameGame(parsed.data),
      () => {
        handleOpenChange(false);
        toast.add({ type: "success", title: tDone("rename") });
      }
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={returnFocusRef} className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="contents">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description", SIMULATION_TITLE_LENGTH)}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="font-medium">
              {t("label")}
            </label>
            <Input
              id={inputId}
              name="title"
              defaultValue={title}
              maxLength={SIMULATION_TITLE_LENGTH.max}
              autoComplete="off"
              aria-invalid={isInvalid}
              aria-describedby={isInvalid ? errorId : undefined}
              className="h-11 border-muted-foreground"
            />
            {isInvalid && (
              <p id={errorId} role="alert" className="text-sm font-medium">
                {t("invalid", SIMULATION_TITLE_LENGTH)}
              </p>
            )}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" className="min-h-11 px-4" />}>
              {t("cancel")}
            </DialogClose>
            <Button type="submit" className="min-h-11 px-4" disabled={isPending}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
