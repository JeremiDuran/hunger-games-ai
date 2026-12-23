"use client";

import { useTranslations } from "next-intl";
import { loadPreset } from "@/app/[locale]/presets/actions";
import { toast } from "@/components/ui/toast";
import { useSetup } from "@/lib/setup/setup-context";
import { usePresetAction } from "./use-preset-action";

/** Loads one of the user's presets into the setup wizard. */
export function useApplyPreset() {
  const t = useTranslations("presets.done");
  const { applyDraft } = useSetup();
  const { isPending, run } = usePresetAction();

  const applyPreset = (presetId: string) =>
    run(
      () => loadPreset(presetId),
      ({ preset }) => {
        applyDraft(preset.draft);
        toast.add({ type: "success", title: t("load", { name: preset.name }) });
      }
    );

  return { isPending, applyPreset };
}
