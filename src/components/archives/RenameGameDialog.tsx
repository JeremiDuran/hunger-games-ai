"use client";

import type { RefObject } from "react";
import { useTranslations } from "next-intl";
import { renameGame } from "@/app/[locale]/archives/actions";
import { TextPromptDialog } from "@/components/common/TextPromptDialog";
import { toast } from "@/components/ui/toast";
import { arenaSetupSchema, SIMULATION_TITLE_LENGTH } from "@/lib/schemas/setup";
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

  const handleSubmit = (newTitle: string) =>
    run(
      () => renameGame({ gameId, title: newTitle }),
      () => {
        onOpenChange(false);
        toast.add({ type: "success", title: tDone("rename") });
      }
    );

  return (
    <TextPromptDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("description", SIMULATION_TITLE_LENGTH)}
      label={t("label")}
      invalidMessage={t("invalid", SIMULATION_TITLE_LENGTH)}
      schema={arenaSetupSchema.shape.simulationTitle}
      maxLength={SIMULATION_TITLE_LENGTH.max}
      defaultValue={title}
      isPending={isPending}
      onSubmit={handleSubmit}
      finalFocus={returnFocusRef}
    />
  );
}
