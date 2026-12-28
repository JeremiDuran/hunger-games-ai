"use client";

import React, { useCallback } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Trees, Users, Sliders, ShieldCheck, ArrowLeft } from "lucide-react";
import { useSetup } from "@/lib/setup/setup-context";
import { SetupTab } from "@/types/setup";
import { useThemeEngine } from "@/lib/theme-context";
import { AuthStatusBadge } from "@/components/auth/AuthStatusBadge";

export function SetupHeaderNav() {
  const t = useTranslations("setup");
  const {
    activeTab,
    setActiveTab,
    isArenaValid,
    isTributesValid,
    isRulesValid,
    isLaunchReady,
    validateArenaStep,
    validateTributesStep,
  } = useSetup();
  const { activePalette } = useThemeEngine();

  const handleTabClick = useCallback(
    (tabId: SetupTab) => {
      if (tabId === "arena") {
        setActiveTab("arena");
        return;
      }

      // Validating Step 1 before allowing forward progression
      const isArenaOk = validateArenaStep();
      if (!isArenaOk) {
        setActiveTab("arena");
        const firstErrorEl = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (firstErrorEl) {
          firstErrorEl.focus();
          firstErrorEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      if (tabId === "tributes") {
        setActiveTab("tributes");
        return;
      }

      const isTributesOk = validateTributesStep();
      if (!isTributesOk) {
        setActiveTab("tributes");
        const firstErrorEl = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (firstErrorEl) {
          firstErrorEl.focus();
          firstErrorEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      if (tabId === "rules") {
        setActiveTab("rules");
        return;
      }

      if (tabId === "summary") {
        setActiveTab("summary");
      }
    },
    [setActiveTab, validateArenaStep, validateTributesStep]
  );

  const tabs: { id: SetupTab; label: string; icon: React.ElementType; isReady: boolean }[] = [
    {
      id: "arena",
      label: t("tabs.arena"),
      icon: Trees,
      isReady: isArenaValid,
    },
    {
      id: "tributes",
      label: t("tabs.tributes"),
      icon: Users,
      isReady: isTributesValid,
    },
    {
      id: "rules",
      label: t("tabs.rules"),
      icon: Sliders,
      isReady: isRulesValid,
    },
    {
      id: "summary",
      label: t("tabs.summary"),
      icon: ShieldCheck,
      isReady: isLaunchReady,
    },
  ];

  return (
    // Below md the first row (h-16) scrolls away and only the steps stay on screen.
    <header className="w-full border-b border-border/70 bg-card/60 backdrop-blur-md sticky -top-16 md:top-0 z-30 shadow-xs">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 md:py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between md:gap-3">
        {/* Left: Back Link */}
        <div className="flex h-16 md:h-auto items-center gap-2">
          <Link
            href="/lobby"
            className="inline-flex min-h-11 min-w-11 justify-center md:min-h-0 items-center gap-1.5 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors px-2.5 py-1.5 clip-chamfer-xs bg-muted/40 hover:bg-muted/80 border border-border"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t("backToLobby")}</span>
          </Link>
        </div>

        {/* Center: Staging Tabs */}
        <nav
          aria-label={t("tabs.label")}
          className="order-last md:order-none w-full md:w-auto flex items-center gap-1 sm:gap-2 mb-1.5 md:mb-0 p-1 bg-background/80 border border-border/80 clip-chamfer-sm"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab.id)}
                aria-current={isActive ? "step" : undefined}
                className={`relative min-w-0 min-h-11 md:min-h-0 inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-1.5 clip-chamfer-xs text-xs font-mono font-bold uppercase transition-all duration-200 cursor-pointer ${
                  isActive
                    ? "flex-1 md:flex-none text-black shadow-[0_0_15px_var(--theme-glow)]"
                    : "w-12 md:w-auto shrink-0 md:shrink text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
                style={
                  isActive
                    ? {
                        background: `linear-gradient(to right, ${activePalette.accentHex}, ${activePalette.highlightHex})`,
                      }
                    : undefined
                }
              >
                <Icon className={`h-4 w-4 md:h-3.5 md:w-3.5 shrink-0 ${isActive ? "text-black" : "text-primary"}`} aria-hidden="true" />
                <span className={isActive ? "truncate" : "sr-only md:not-sr-only"}>{tab.label}</span>
                {tab.isReady && !isActive && (
                  <span className="absolute top-1.5 right-1.5 md:static h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: account. Leaves room for the appearance button on small screens. */}
        <div className="flex items-center gap-2.5 pr-14 md:pr-0">
          <AuthStatusBadge />
        </div>
      </div>
    </header>
  );
}
