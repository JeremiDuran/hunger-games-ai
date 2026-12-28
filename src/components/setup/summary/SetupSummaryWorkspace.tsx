"use client";

import React, { useCallback, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  Trees,
  Users,
  Sliders,
  Flame,
  ArrowRight,
  Edit3,
  AlertCircle,
  Radio,
  Skull,
  Award,
  BookOpen,
  ChevronDown,
  ChevronUp,
  UtensilsCrossed,
  CloudLightning,
} from "lucide-react";
import { SavePresetSection } from "@/components/presets/SavePresetSection";
import { useSetup } from "@/lib/setup/setup-context";
import { RULE_LABEL_KEYS } from "@/lib/setup/rule-labels";
import { useThemeEngine } from "@/lib/theme-context";
import { CompactTributeFormation } from "./CompactTributeFormation";
import { CreditsEstimate } from "./CreditsEstimate";

type LaunchError = "launchError" | "limitReached" | "noCredits" | "storageFull";

const LAUNCH_ERRORS: Partial<Record<string, LaunchError>> = {
  insufficient_credits: "noCredits",
  limit_reached: "limitReached",
  storage_full: "storageFull",
};

export function SetupSummaryWorkspace() {
  const t = useTranslations("setup.summary");
  const tArena = useTranslations("setup.arena");
  const tRules = useTranslations("setup.rules");
  const {
    arenaState,
    tributes,
    districtCount,
    rulesState,
    isArenaValid,
    isTributesValid,
    isLaunchReady,
    gameStatus,
    setActiveTab,
    validateArenaStep,
    validateTributesStep,
    rematchOf,
  } = useSetup();
  const { activePalette } = useThemeEngine();
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<LaunchError | null>(null);
  const [showLore, setShowLore] = useState(false);
  const router = useRouter();
  const isEditable = gameStatus === "setup";

  const handleEditArena = useCallback(() => {
    setActiveTab("arena");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setActiveTab]);

  const handleEditTributes = useCallback(() => {
    setActiveTab("tributes");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setActiveTab]);

  const handleEditRules = useCallback(() => {
    setActiveTab("rules");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setActiveTab]);

  const launch = useCallback(async () => {
    const isArenaOk = validateArenaStep();
    if (!isArenaOk) {
      setActiveTab("arena");
      return;
    }

    const isTributesOk = validateTributesStep();
    if (!isTributesOk) {
      setActiveTab("tributes");
      return;
    }

    setIsLaunching(true);
    setLaunchError(null);

    try {
      const res = await fetch("/api/game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ arena: arenaState, rules: rulesState, tributes, rematchOf }),
      });

      if (res.status === 401) {
        // The session ended while the setup was open. The draft stays in this tab, so signing in brings it back.
        const { pathname, search } = window.location;
        router.push({ pathname: "/login", query: { next: pathname + search } });
        return;
      }

      const data: { gameId?: string; error?: string } = await res.json();
      if (!res.ok || !data.gameId) {
        setLaunchError(LAUNCH_ERRORS[data.error ?? ""] ?? "launchError");
        setIsLaunching(false);
        return;
      }

      router.push(`/game/${data.gameId}`);
    } catch (err) {
      console.error("[SetupSummary] Launch error:", err);
      setLaunchError("launchError");
      setIsLaunching(false);
    }
  }, [
    arenaState,
    tributes,
    rulesState,
    rematchOf,
    validateArenaStep,
    validateTributesStep,
    setActiveTab,
    router,
  ]);

  const activeHazardsList = [
    {
      key: "bloodbath",
      label: tArena("hazards.bloodbath"),
      active: arenaState.hazards.enableBloodbath,
    },
    {
      key: "muttations",
      label: tArena("hazards.muttations"),
      active: arenaState.hazards.enableMuttations,
    },
    {
      key: "disasters",
      label: tArena("hazards.disasters"),
      active: arenaState.hazards.enableDisasters,
    },
    {
      key: "sponsorDrops",
      label: tArena("hazards.sponsorDrops"),
      active: arenaState.hazards.enableSponsorDrops,
    },
  ];

  const rules = [
    { label: "pacingSpeed", icon: Radio, value: tRules(RULE_LABEL_KEYS.pacing[rulesState.pacing]) },
    { label: "combatLethality", icon: Skull, value: tRules(RULE_LABEL_KEYS.combatLethality[rulesState.combatLethality]) },
    { label: "alliances", icon: Users, value: tRules(RULE_LABEL_KEYS.allianceDynamic[rulesState.allianceDynamic]) },
    { label: "narrativeVoice", icon: BookOpen, value: tRules(RULE_LABEL_KEYS.narrativeVoice[rulesState.narrativeVoice]) },
    { label: "victoryCondition", icon: Award, value: tRules(RULE_LABEL_KEYS.victoryCondition[rulesState.victoryCondition]) },
    { label: "feastLabel", icon: UtensilsCrossed, value: t(rulesState.enableMidGameFeast ? "on" : "off") },
    { label: "specialEventsLabel", icon: CloudLightning, value: t(rulesState.enableSpecialEvents ? "on" : "off") },
  ] as const;

  return (
    <div className="space-y-8 w-full animate-fadeIn pb-12">
      {/* Validation Warning Alert if any step is incomplete */}
      {!isLaunchReady && isEditable && (
        <div className="p-4 clip-chamfer-sm bg-destructive/15 border-2 border-destructive/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-destructive-foreground">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0" />
            <span className="text-xs sm:text-sm font-mono font-bold text-foreground">
              {t("validationErrorBanner")}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!isArenaValid && (
              <button
                type="button"
                onClick={handleEditArena}
                className="px-2.5 py-1 text-xs font-mono font-bold uppercase clip-chamfer-xs bg-destructive text-destructive-foreground hover:brightness-110 cursor-pointer"
              >
                {t("fixArena")}
              </button>
            )}
            {!isTributesValid && (
              <button
                type="button"
                onClick={handleEditTributes}
                className="px-2.5 py-1 text-xs font-mono font-bold uppercase clip-chamfer-xs bg-destructive text-destructive-foreground hover:brightness-110 cursor-pointer"
              >
                {t("fixTributes")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Launch Error Alert */}
      {launchError && (
        <div role="alert" className="p-4 clip-chamfer-sm bg-red-950/40 border-2 border-red-500/80 text-red-200 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
          <div className="text-xs sm:text-sm font-mono font-bold">
            <span>{t(launchError)}</span>
          </div>
        </div>
      )}

      {/* 1. Simulation & Arena Environmental Parameters Card */}
      <section
        aria-labelledby="section-arena-summary"
        className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 space-y-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5 text-primary">
            <Trees className="h-4 w-4" />
            <h2
              id="section-arena-summary"
              className="text-sm sm:text-base font-serif font-bold uppercase tracking-wider text-foreground"
            >
              {t("arenaHeading")}
            </h2>
          </div>
          {isEditable && (
            <button
              type="button"
              onClick={handleEditArena}
              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-muted-foreground hover:text-primary transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{t("editArena")}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Simulation & Arena Name */}
          <div className="space-y-1 p-3.5 clip-chamfer-xs bg-background/80 border border-border/70">
            <span className="text-xs font-mono font-bold uppercase text-muted-foreground tracking-wider">
              {t("simulationTitleLabel")}
            </span>
            <p className="text-sm sm:text-base font-serif font-bold text-foreground">
              {arenaState.simulationTitle || "—"}
            </p>
          </div>

          <div className="space-y-1 p-3.5 clip-chamfer-xs bg-background/80 border border-border/70">
            <span className="text-xs font-mono font-bold uppercase text-muted-foreground tracking-wider">
              {t("arenaNameLabel")}
            </span>
            <p className="text-sm sm:text-base font-serif font-bold text-primary">
              {arenaState.arenaName || "—"}
            </p>
          </div>
        </div>

        {/* Environmental Lore (Toggable, default hidden) */}
        {arenaState.arenaDescription && (
          <div className="space-y-2 pt-1 border-t border-border/40">
            <button
              type="button"
              onClick={() => setShowLore((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs font-mono font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer py-1"
            >
              {showLore ? (
                <ChevronUp className="h-3.5 w-3.5 text-primary" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-primary" />
              )}
              <span>{showLore ? t("hideLore") : t("viewLore")}</span>
            </button>

            {showLore && (
              <div className="space-y-1.5 p-3.5 clip-chamfer-xs bg-background/60 border border-border/60 animate-fadeIn">
                <p className="text-xs sm:text-sm text-foreground/90 font-sans leading-relaxed">
                  {arenaState.arenaDescription}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Active Hazards Matrix */}
        <div className="space-y-2">
          <span className="text-xs font-mono font-bold uppercase text-muted-foreground tracking-wider">
            {t("activeHazardsLabel")}
          </span>
          <div className="flex flex-wrap gap-2">
            {activeHazardsList.map((hazard) => (
              <span
                key={hazard.key}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 clip-chamfer-xs text-xs font-mono ${
                  hazard.active
                    ? "bg-primary/15 border border-primary/40 text-foreground font-bold"
                    : "bg-muted/30 border border-border/40 text-muted-foreground/60 line-through"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hazard.active ? "bg-primary" : "bg-muted-foreground/40"
                  }`}
                />
                <span>{hazard.label}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Compact Tribute Formation Card */}
      <section
        aria-labelledby="section-tributes-summary"
        className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5 text-primary">
            <Users className="h-4 w-4" />
            <div>
              <h2
                id="section-tributes-summary"
                className="text-sm sm:text-base font-serif font-bold uppercase tracking-wider text-foreground"
              >
                {t("tributesHeading")}
              </h2>
              <p className="text-xs font-mono text-muted-foreground">
                {t("tributesSubtitle", { count: tributes.length, districts: districtCount })}
              </p>
            </div>
          </div>
          {isEditable && (
            <button
              type="button"
              onClick={handleEditTributes}
              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-muted-foreground hover:text-primary transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{t("editTributes")}</span>
            </button>
          )}
        </div>

        {/* Dynamic Compact Tribute Formation Grid */}
        <CompactTributeFormation
          tributes={tributes}
          onSelectTribute={isEditable ? () => handleEditTributes() : undefined}
        />
      </section>

      {/* 3. Simulation Rules & Storytelling Directives Card */}
      <section
        aria-labelledby="section-rules-summary"
        className="p-5 sm:p-6 clip-chamfer-md bg-card/85 border border-border/80 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5 text-primary">
            <Sliders className="h-4 w-4" />
            <h2
              id="section-rules-summary"
              className="text-sm sm:text-base font-serif font-bold uppercase tracking-wider text-foreground"
            >
              {t("rulesHeading")}
            </h2>
          </div>
          {isEditable && (
            <button
              type="button"
              onClick={handleEditRules}
              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-muted-foreground hover:text-primary transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{t("editRules")}</span>
            </button>
          )}
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {rules.map(({ label, value, icon: Icon }) => (
            <div key={label} className="p-3 clip-chamfer-xs bg-background/80 border border-border/70 space-y-1">
              <dt className="flex items-center gap-1 text-xs font-mono text-muted-foreground">
                <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {t(label)}
              </dt>
              <dd className="text-xs font-mono font-bold text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <SavePresetSection />

      {/* 4. Centered Command Action Zone at the Bottom */}
      <div className="pt-6 flex flex-col items-center justify-center space-y-4">
        <CreditsEstimate tributeCount={tributes.length} narrator={rulesState.narrator} />

        {/* Main Launch Button */}
        <button
          type="button"
          onClick={launch}
          disabled={!isLaunchReady || isLaunching}
          style={{
            background: `linear-gradient(to right, ${activePalette.accentHex}, ${activePalette.highlightHex})`,
          }}
          className={`w-full max-w-lg inline-flex items-center justify-center gap-3 px-8 py-4 sm:py-5 clip-chamfer-md text-black font-mono font-black text-sm sm:text-base tracking-wider uppercase border border-yellow-300 shadow-[0_0_35px_var(--theme-glow),0_6px_0_rgba(0,0,0,0.35)] transition-all duration-300 ${
            isLaunchReady && !isLaunching
              ? "hover:brightness-115 hover:scale-[1.02] active:translate-y-1 active:shadow-none cursor-pointer"
              : "opacity-60 cursor-not-allowed"
          }`}
        >
          <Flame className="h-5 w-5 fill-black text-black" />
          <span>{isLaunching ? t("launchingProgress") : t("launchGameCta")}</span>
          <ArrowRight className="h-5 w-5 text-black" />
        </button>
      </div>
    </div>
  );
}
