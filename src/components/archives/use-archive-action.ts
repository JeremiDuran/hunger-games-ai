"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ArchiveActionResult } from "@/app/[locale]/archives/actions";
import { toast } from "@/components/ui/toast";

/** Runs a server action, and reports any failure in a toast. */
export function useArchiveAction() {
  const t = useTranslations("archives.errors");
  const [isPending, startTransition] = useTransition();

  const run = (action: () => Promise<ArchiveActionResult>, onSuccess: (count: number) => void) => {
    startTransition(async () => {
      const result = await action().catch((error: unknown): ArchiveActionResult => {
        // The request itself failed, for example because the user is offline.
        console.error("[archives] Action request failed", error);
        return { ok: false, error: "failed" };
      });
      if (result.ok) onSuccess(result.count);
      else toast.add({ type: "error", title: t(result.error) });
    });
  };

  return { isPending, run };
}
