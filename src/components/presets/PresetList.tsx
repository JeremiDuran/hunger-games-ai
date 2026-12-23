"use client";

import { useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { PresetSummary } from "@/lib/dal/presets";
import { PRESET_KINDS } from "@/lib/schemas/presets";
import { PresetRow } from "./PresetRow";

interface PresetListProps {
  presets: PresetSummary[];
  /** Shown when there are no presets. The heading stays, so it can take the focus after the last one is deleted. */
  emptyState: ReactNode;
}

export function PresetList({ presets, emptyState }: PresetListProps) {
  const t = useTranslations("presets");
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-8">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        {t("listHeading")}
      </h2>
      {presets.length === 0 && emptyState}
      {PRESET_KINDS.map((kind) => {
        const presetsOfKind = presets.filter((preset) => preset.kind === kind);
        if (presetsOfKind.length === 0) return null;
        return (
          <section key={kind} aria-labelledby={`presets-${kind}`} className="flex flex-col gap-3">
            <div>
              <h3 id={`presets-${kind}`} className="text-lg font-serif font-bold">
                {t(`kinds.${kind}`)}
              </h3>
              <p className="text-sm text-muted-foreground">{t(`contents.${kind}`)}</p>
            </div>
            <ul className="flex flex-col gap-3">
              {presetsOfKind.map((preset) => (
                <li key={preset.id}>
                  <PresetRow preset={preset} listHeadingRef={headingRef} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
