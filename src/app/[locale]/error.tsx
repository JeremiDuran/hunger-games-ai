"use client";

import { useEffect } from "react";
import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Also shown when the visitor cannot be recognised. Next.js hides the reason of an error, so the text is general. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("pageError");
  const tCommon = useTranslations("common");

  useEffect(() => {
    console.error("[page] Page failed", error);
  }, [error]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center outline-none"
    >
      <CloudOff className="size-10 text-primary" aria-hidden="true" />
      <div role="alert" className="flex flex-col items-center gap-3">
        <h1 className="text-xl font-serif font-bold uppercase tracking-wider">{t("title")}</h1>
        <p className="max-w-md text-sm font-mono text-muted-foreground">{t("body")}</p>
      </div>
      <Button className="mt-2 min-h-11 px-4" onClick={() => retry()}>
        {tCommon("retry")}
      </Button>
    </main>
  );
}
