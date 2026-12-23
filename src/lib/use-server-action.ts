"use client";

import { useTransition } from "react";
import { toast } from "@/components/ui/toast";

type Failure<Code extends string> = { ok: false; error: Code };

/** Runs server actions, and reports any failure in a toast. */
export function useServerAction<Code extends string>(errorMessage: (code: Code | "failed") => string) {
  const [isPending, startTransition] = useTransition();

  const run = <Success extends { ok: true }>(
    action: () => Promise<Success | Failure<Code>>,
    onSuccess: (result: Success) => void
  ) => {
    startTransition(async () => {
      const result = await action().catch((error: unknown): Failure<"failed"> => {
        // The request itself failed, for example because the user is offline.
        console.error("[action] Request failed", error);
        return { ok: false, error: "failed" };
      });
      if (result.ok) onSuccess(result);
      else toast.add({ type: "error", title: errorMessage(result.error) });
    });
  };

  return { isPending, run };
}
