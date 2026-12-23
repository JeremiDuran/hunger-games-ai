"use client";

import { useTranslations } from "next-intl";
import type { PresetActionResult } from "@/app/[locale]/presets/actions";
import { useServerAction } from "@/lib/use-server-action";

export function usePresetAction() {
  const t = useTranslations("presets.errors");
  return useServerAction<Extract<PresetActionResult, { ok: false }>["error"]>(t);
}
