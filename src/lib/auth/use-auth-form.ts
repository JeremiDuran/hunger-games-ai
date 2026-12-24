"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { z } from "zod";
import type { FormStatus } from "@/components/auth/FormMessage";
import { getAuthFieldError, PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/lib/schemas/auth";
import type { AuthErrorCode, AuthResult } from "./actions";

/**
 * Sends forms to the account actions and keeps the message to show. `submit` checks the values in the browser first,
 * for a quick answer; the action checks them again.
 */
export function useAuthForm() {
  const t = useTranslations("auth.messages");
  const [status, setStatus] = useState<FormStatus | null>(null);
  const [isPending, startTransition] = useTransition();

  const showError = (code: AuthErrorCode) => setStatus({ type: "error", text: t(code) });

  /** `onSuccess` returns the text to show, or nothing when it leaves the page. */
  const run = (action: () => Promise<AuthResult>, onSuccess: () => string | void) => {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return showError(result.error);
        const text = onSuccess();
        if (text) setStatus({ type: "success", text });
      } catch (error) {
        // The request itself failed, for example because the user is offline.
        console.error("[auth] Request failed", error);
        showError("failed");
      }
    });
  };

  const submit = <Schema extends z.ZodType>(
    schema: Schema,
    values: z.input<Schema>,
    action: (input: z.input<Schema>) => Promise<AuthResult>,
    onSuccess: () => string | void
  ) => {
    const parsed = schema.safeParse(values);
    if (parsed.success) return run(() => action(values), onSuccess);

    const field = getAuthFieldError(parsed.error);
    setStatus({
      type: "error",
      text: field ? t(field, { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }) : t("invalid"),
    });
  };

  return { status, setStatus, isPending, run, submit };
}
