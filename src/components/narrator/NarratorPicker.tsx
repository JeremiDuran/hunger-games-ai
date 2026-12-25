"use client";

import { useId } from "react";
import { Feather, Gem, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { NARRATOR_IDS, NARRATORS, type Narrator } from "@/config/narrators";
import { cn } from "@/lib/utils";

const ICONS: Record<Narrator, LucideIcon> = { standard: Feather, premium: Gem };

interface NarratorPickerProps {
  value: Narrator;
  onChange: (narrator: Narrator) => void;
  /** Names the group for screen readers. */
  labelledBy: string;
  disabled?: boolean;
  className?: string;
}

export function NarratorPicker({ value, onChange, labelledBy, disabled, className }: NarratorPickerProps) {
  const t = useTranslations("narrator");
  const name = useId();

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={cn("grid gap-3", className)}>
      {NARRATOR_IDS.map((narrator) => {
        const Icon = ICONS[narrator];
        return (
          <label
            key={narrator}
            className="flex items-start gap-3 p-4 clip-chamfer-sm border border-border/70 bg-card/40 transition-colors cursor-pointer hover:border-primary/40 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              type="radio"
              name={name}
              value={narrator}
              checked={narrator === value}
              disabled={disabled}
              onChange={() => onChange(narrator)}
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 space-y-1">
              <span className="flex items-center gap-1.5 text-sm font-serif font-bold text-foreground">
                <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                {t(`${narrator}.name`)}
              </span>
              <span className="block text-xs font-mono font-bold text-primary">
                {t("price", { count: NARRATORS[narrator].credits })}
              </span>
              <span className="block text-xs leading-relaxed text-muted-foreground">{t(`${narrator}.description`)}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
