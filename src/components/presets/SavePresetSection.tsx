"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { savePreset } from "@/app/[locale]/presets/actions";
import { TextPromptDialog } from "@/components/common/TextPromptDialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Link } from "@/i18n/navigation";
import { PRESET_KINDS, PRESET_NAME_LENGTH, presetNameSchema, type PresetKind } from "@/lib/schemas/presets";
import { useSetup } from "@/lib/setup/setup-context";
import { cn } from "@/lib/utils";
import { usePresetAction } from "./use-preset-action";

/** Lets a registered user keep parts of the current setup for later games. */
export function SavePresetSection() {
  const t = useTranslations("presets");
  const { arenaState, rulesState, tributesState, isArenaValid, isTributesValid } = useSetup();
  const { isPending, run } = usePresetAction();
  const [kind, setKind] = useState<PresetKind>("arena");
  const [isOpen, setIsOpen] = useState(false);

  const canSave: Record<PresetKind, boolean> = { arena: isArenaValid, roster: isTributesValid };

  const handleSave = (name: string) =>
    run(
      () =>
        savePreset(
          kind === "arena"
            ? { kind, name, draft: { arena: arenaState, rules: rulesState } }
            : { kind, name, draft: { tributes: tributesState } }
        ),
      () => {
        setIsOpen(false);
        toast.add({ type: "success", title: t("done.save", { name }) });
      }
    );

  return (
    <section
      aria-labelledby="section-save-preset"
      className="flex flex-col gap-4 clip-chamfer-md border border-border/80 bg-card/85 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between"
    >
      <div>
        <h3 id="section-save-preset" className="text-sm sm:text-base font-serif font-bold uppercase tracking-wider">
          {t("save.heading")}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("save.body")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESET_KINDS.map((presetKind) => (
          <Button
            key={presetKind}
            variant="outline"
            className="min-h-11 px-3"
            disabled={!canSave[presetKind]}
            onClick={() => {
              setKind(presetKind);
              setIsOpen(true);
            }}
          >
            <Save data-icon="inline-start" aria-hidden="true" />
            {t(`save.${presetKind}`)}
          </Button>
        ))}
        <Link href="/presets" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 px-3")}>
          {t("manage")}
        </Link>
      </div>

      <TextPromptDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        title={t(`save.${kind}`)}
        description={t(`contents.${kind}`)}
        label={t("nameLabel")}
        invalidMessage={t("nameInvalid", PRESET_NAME_LENGTH)}
        schema={presetNameSchema}
        maxLength={PRESET_NAME_LENGTH.max}
        defaultValue={kind === "arena" ? arenaState.arenaName.slice(0, PRESET_NAME_LENGTH.max) : ""}
        isPending={isPending}
        onSubmit={handleSave}
      />
    </section>
  );
}
