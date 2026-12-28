"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { PacingSelector } from "./PacingSelector";
import { GamemakerDirectives } from "./GamemakerDirectives";
import { NarrativeVoiceSelector } from "./NarrativeVoiceSelector";
import { NarratorSelector } from "./NarratorSelector";

export function RulesPacingWorkspace() {
  const t = useTranslations("setup.rules");

  return (
    <div className="space-y-10 w-full animate-fadeIn">
      {/* 1. Animations */}
      <section aria-labelledby="section-pacing" className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2
            id="section-pacing"
            className="text-base font-serif font-bold uppercase tracking-wider text-foreground"
          >
            {t("pacingSpeed.title")}
          </h2>
        </div>
        <div className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 shadow-xs">
          <PacingSelector />
        </div>
      </section>

      {/* 2. Gamemaker Directives & Combat Rules */}
      <section aria-labelledby="section-directives" className="space-y-4">
        <GamemakerDirectives />
      </section>

      {/* 3. AI Narrative Storytelling Persona */}
      <section aria-labelledby="section-voice" className="space-y-4">
        <div className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 shadow-xs">
          <NarrativeVoiceSelector />
        </div>
        <div className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 shadow-xs">
          <NarratorSelector />
        </div>
      </section>
    </div>
  );
}

