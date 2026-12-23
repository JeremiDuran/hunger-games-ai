"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function PresetsError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("presets.loadError");
  const tCommon = useTranslations("common");

  useEffect(() => {
    console.error("[presets] Page failed", error);
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-xl font-serif font-bold">{t("title")}</h1>
      <p className="text-sm font-mono text-muted-foreground">{t("body")}</p>
      <Button className="min-h-11 px-4" onClick={() => retry()}>
        {tCommon("retry")}
      </Button>
    </div>
  );
}
