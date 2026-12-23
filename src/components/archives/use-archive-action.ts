"use client";

import { useTranslations } from "next-intl";
import type { ArchiveActionResult } from "@/app/[locale]/archives/actions";
import { useServerAction } from "@/lib/use-server-action";

export function useArchiveAction() {
  const t = useTranslations("archives.errors");
  const { isPending, run } = useServerAction<Extract<ArchiveActionResult, { ok: false }>["error"]>(t);

  return {
    isPending,
    run: (action: () => Promise<ArchiveActionResult>, onSuccess: (count: number) => void) =>
      run(action, ({ count }) => onSuccess(count)),
  };
}
