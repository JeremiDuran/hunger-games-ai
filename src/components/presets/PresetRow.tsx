"use client";

import { useRef, useState, type RefObject } from "react";
import { Pencil, Play, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { deletePreset, renamePreset } from "@/app/[locale]/presets/actions";
import { TextPromptDialog } from "@/components/common/TextPromptDialog";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Link } from "@/i18n/navigation";
import type { PresetSummary } from "@/lib/dal/presets";
import { PRESET_NAME_LENGTH, presetNameSchema } from "@/lib/schemas/presets";
import { cn } from "@/lib/utils";
import { usePresetAction } from "./use-preset-action";

interface PresetRowProps {
  preset: PresetSummary;
  /** Receives keyboard focus after deleting, because this row is gone then. */
  listHeadingRef: RefObject<HTMLHeadingElement | null>;
}

export function PresetRow({ preset, listHeadingRef }: PresetRowProps) {
  const t = useTranslations("presets");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { isPending, run } = usePresetAction();
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const renameButtonRef = useRef<HTMLButtonElement>(null);

  const { id, name } = preset;

  const handleRename = (newName: string) =>
    run(
      () => renamePreset({ presetId: id, name: newName }),
      () => {
        setIsRenaming(false);
        toast.add({ type: "success", title: t("done.rename") });
      }
    );

  const handleDelete = () =>
    run(
      () => deletePreset(id),
      () => {
        toast.add({ type: "success", title: t("done.delete") });
        listHeadingRef.current?.focus();
      }
    );

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border/50 bg-card/90 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h4 className="font-bold wrap-anywhere">{name}</h4>
        <p className="text-sm text-muted-foreground">
          {t("updated", { date: format.dateTime(new Date(preset.updatedAt), { dateStyle: "medium" }) })}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/setup?preset=${id}`}
          aria-label={t("useNamed", { name })}
          className={cn(buttonVariants(), "min-h-11 px-4")}
        >
          <Play data-icon="inline-start" aria-hidden="true" />
          {t("use")}
        </Link>
        <Button
          ref={renameButtonRef}
          variant="outline"
          className="size-11"
          aria-label={t("renameNamed", { name })}
          onClick={() => setIsRenaming(true)}
        >
          <Pencil aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          className="size-11"
          aria-label={t("deleteNamed", { name })}
          onClick={() => setIsDeleting(true)}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      <TextPromptDialog
        isOpen={isRenaming}
        onOpenChange={setIsRenaming}
        title={t("renameTitle")}
        description={t(`contents.${preset.kind}`)}
        label={t("nameLabel")}
        invalidMessage={t("nameInvalid", PRESET_NAME_LENGTH)}
        schema={presetNameSchema}
        maxLength={PRESET_NAME_LENGTH.max}
        defaultValue={name}
        isPending={isPending}
        onSubmit={handleRename}
        finalFocus={renameButtonRef}
      />

      <AlertDialog open={isDeleting} onOpenChange={setIsDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">{t("deleteTitle", { name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 px-4">{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="min-h-11 px-4"
              disabled={isPending}
              onClick={handleDelete}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
