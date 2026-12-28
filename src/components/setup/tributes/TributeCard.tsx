"use client";

import React, { memo } from "react";
import { useTranslations } from "next-intl";
import {
  User,
  AlertCircle,
  Edit3,
} from "lucide-react";
import { TributePortrait } from "@/components/tributes/TributePortrait";
import { TributeData, TributeGender } from "@/types/setup";
import { useSetup } from "@/lib/setup/setup-context";

interface TributeCardProps {
  tribute: TributeData;
  indexInDistrict: number;
  onEdit: (tributeId: string) => void;
}

const GENDER_LABEL_KEYS = {
  female: "genderFemale",
  male: "genderMale",
  non_binary: "genderNonBinary",
  unspecified: "genderUnspecified",
} as const satisfies Record<TributeGender, string>;

export const TributeCard = memo(function TributeCard({
  tribute,
  indexInDistrict,
  onEdit,
}: TributeCardProps) {
  const t = useTranslations("setup.tributes");
  const { tributeErrors, tributesTouched } = useSetup();

  const errors = tributeErrors[tribute.id] || {};
  const isTouched = tributesTouched[tribute.id] || false;
  const hasNameError = (isTouched || tribute.name.length > 0) && Boolean(errors.name);
  const isNameEmpty = !tribute.name.trim();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onEdit(tribute.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onEdit(tribute.id);
        }
      }}
      aria-label={t("editNamed", { name: tribute.name || t("unnamedTribute"), district: tribute.district })}
      className={`group relative p-4 clip-chamfer-md bg-card/85 backdrop-blur-sm border transition-all duration-300 cursor-pointer flex flex-col justify-between select-none ${
        hasNameError || (isTouched && isNameEmpty)
          ? "border-red-500/80 shadow-[0_0_15px_rgba(239,68,68,0.25)] bg-red-950/10"
          : "border-border/80 hover:border-primary/80 hover:shadow-[0_0_20px_var(--theme-glow)] hover:bg-card/95"
      }`}
    >
      {/* Corner Capitol Accent Marker */}
      <div className="absolute top-0 right-0 w-3 h-3 bg-primary/30 group-hover:bg-primary/70 transition-colors clip-chamfer-xs pointer-events-none" />

      {/* Top Meta Bar */}
      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-border/50">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              hasNameError || (isTouched && isNameEmpty)
                ? "bg-red-500 animate-pulse"
                : "bg-primary group-hover:shadow-[0_0_8px_var(--theme-glow)]"
            }`}
            aria-hidden="true"
          />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
            {t("slotNumber", { slot: indexInDistrict })}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasNameError && (
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-red-400 bg-red-500/10 px-1.5 py-0.5 clip-chamfer-xs border border-red-500/30">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>{t("invalid")}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-primary">
            <Edit3 className="h-3 w-3" aria-hidden="true" />
            {t("editTribute")}
          </span>
        </div>
      </div>

      {/* Main Identity Layout: Portrait + Details */}
      <div className="flex items-center gap-3.5">
        {/* Holographic Portrait Thumbnail */}
        <div className="relative shrink-0 w-16 h-20 sm:w-18 sm:h-22 clip-chamfer-xs bg-background/90 border border-border group-hover:border-primary/50 overflow-hidden flex items-center justify-center shadow-inner transition-colors">
          <TributePortrait
            src={tribute.avatarUrl}
            alt={tribute.name}
            sizes="72px"
            className="object-cover object-top transition-transform duration-300 group-hover:scale-105"
            fallback={
              <User className="h-7 w-7 text-primary/30 group-hover:text-primary/60 transition-colors" aria-hidden="true" />
            }
          />
        </div>

        {/* Name and Tags */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Tribute Name */}
          <div>
            <h3
              className={`font-mono font-bold text-sm tracking-wide line-clamp-2 break-words ${
                isNameEmpty
                  ? "text-muted-foreground/60 italic text-xs"
                  : "text-foreground group-hover:text-primary transition-colors"
              }`}
            >
              {tribute.name.trim() || t("unnamedTribute")}
            </h3>
          </div>

          {/* Badges: Gender */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-block text-xs font-mono font-semibold px-2 py-0.5 clip-chamfer-xs bg-muted/40 text-muted-foreground border border-border group-hover:border-border/80">
              {t(GENDER_LABEL_KEYS[tribute.gender])}
            </span>
          </div>

          {/* Backstory snippet / Lore preview if exists */}
          {tribute.personality ? (
            <p className="text-xs font-mono text-muted-foreground line-clamp-2 italic">
              &quot;{tribute.personality}&quot;
            </p>
          ) : tribute.physicalAspect ? (
            <p className="text-xs font-mono text-muted-foreground line-clamp-2">
              {tribute.physicalAspect}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
});
