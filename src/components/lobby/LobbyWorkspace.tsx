"use client";

import { Link, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  Shield,
  Sparkles,
  Swords,
  Coins,
  Mail,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  LogOut,
  ArrowRight,
  FolderArchive,
  Terminal,
  User,
} from "lucide-react";
import { FormMessage } from "@/components/auth/FormMessage";
import { resendConfirmation } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/auth-context";
import { useAuthForm } from "@/lib/auth/use-auth-form";
import { useSignOut } from "@/lib/auth/use-sign-out";
import { useThemeEngine } from "@/lib/theme-context";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { ThemeSidePanel } from "@/components/disclaimer/ThemeSidePanel";
import { BackgroundConstellation } from "@/components/landing/backgrounds/BackgroundConstellation";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";

/** `children` is content rendered on the server, shown between the welcome panel and the actions. */
export function LobbyWorkspace({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const t = useTranslations("lobby");
  const tAuth = useTranslations("auth");

  const { viewer, isPermanent } = useAuth();
  const { signOut } = useSignOut();
  const { activePalette } = useThemeEngine();
  const { status, isPending, run } = useAuthForm();

  useKeyboardShortcuts({
    BACK_HOME: () => router.push("/"),
  });

  return (
    <div className="min-h-screen relative flex flex-col justify-between overflow-x-clip bg-background text-foreground transition-colors duration-500 selection:bg-primary selection:text-primary-foreground">
      <BackgroundConstellation />
      <ThemeSidePanel />

      <SiteHeader />

      {/* Main Command Hub */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 z-20 outline-none"
      >
        {/* Hero Section */}
        <div className="relative p-6 sm:p-8 clip-chamfer-md border-2 border-primary/50 bg-card/90 backdrop-blur-md shadow-[0_0_35px_var(--theme-glow),0_20px_50px_rgba(0,0,0,0.6)] mb-8">
          <div
            className="absolute top-0 inset-x-0 h-1.5 rounded-t transition-all duration-500"
            style={{
              background: `linear-gradient(to right, ${activePalette.accentHex}, ${activePalette.highlightHex})`,
            }}
          />

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 mb-2 clip-chamfer-xs bg-primary/10 border border-primary/40 text-primary text-xs font-mono font-bold">
                <Terminal className="h-3.5 w-3.5" />
                <span>{t("title")}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wider text-foreground uppercase">
                {t("welcome", { username: (isPermanent && viewer?.username) || tAuth("badge.guestUser") })}
              </h1>
              <p className="text-xs sm:text-sm font-mono text-muted-foreground mt-1">
                {t("subtitle")}
              </p>
            </div>

            {/* Clearance & Token Status Pill */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="px-3 py-1.5 clip-chamfer-xs bg-muted/60 border border-border text-xs font-mono flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-primary" />
                <span className="font-bold text-foreground">
                  {viewer?.role === "admin" ? t("roleAdmin") : t("roleCitizen")}
                </span>
              </div>

              <div className="px-3 py-1.5 clip-chamfer-xs bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                <span>{t("tokensAvailable", { count: viewer?.tokensBalance ?? 0 })}</span>
              </div>
            </div>
          </div>

          {/* A guest who registered, but has not opened the confirmation email yet */}
          {viewer?.pendingEmail && (
            <div className="mt-6 p-4 clip-chamfer-xs bg-amber-950/40 border-2 border-amber-500/60 text-amber-200 text-xs font-mono shadow-[0_0_20px_rgba(245,158,11,0.25)]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <strong className="block text-sm font-bold text-amber-300 uppercase tracking-wider">
                      {t("verificationPendingTitle")}
                    </strong>
                    <p className="mt-0.5">{t("verificationPendingDesc", { email: viewer.pendingEmail })}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => run(resendConfirmation, () => t("resendSuccess"))}
                  disabled={isPending}
                  className="shrink-0 min-h-11 px-3.5 py-2 clip-chamfer-xs bg-amber-500/20 hover:bg-amber-500/30 active:bg-amber-500/40 border border-amber-400 text-amber-200 font-mono font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                >
                  {isPending ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{t(isPending ? "resending" : "resendVerification")}</span>
                </button>
              </div>
              <FormMessage status={status} />
            </div>
          )}

          {/* Accounts exist only after their email is confirmed */}
          {isPermanent && (
            <div className="mt-6 p-3 clip-chamfer-xs bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{t("verifiedBadge")}</span>
            </div>
          )}

          {/* Guest Account Info */}
          {viewer?.isGuest && (
            <div className="mt-6 p-3.5 clip-chamfer-xs bg-primary/10 border border-primary/40 text-primary text-xs font-mono flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{t("guestNotice")}</p>
            </div>
          )}
        </div>

        {children}

        {/* Tactical Action Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Launch Simulation */}
          <div className="relative p-6 clip-chamfer-md border-2 border-primary/60 bg-card/90 backdrop-blur-md flex flex-col justify-between hover:border-primary transition-all group shadow-[0_0_20px_rgba(0,0,0,0.4)]">
            <div>
              <div className="h-10 w-10 clip-chamfer-xs bg-primary/20 border border-primary text-primary flex items-center justify-center mb-4 group-hover:scale-110 transition-transform shadow-[0_0_15px_var(--theme-glow)]">
                <Swords className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-serif font-bold text-foreground uppercase tracking-wider mb-2">
                {t("actions.newGameTitle")}
              </h2>
              <p className="text-xs font-mono text-muted-foreground leading-relaxed mb-6">
                {t("actions.newGameDesc")}
              </p>
            </div>

            <Link
              href="/setup"
              style={{
                background: `linear-gradient(to right, ${activePalette.accentHex}, ${activePalette.highlightHex})`,
              }}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 clip-chamfer-xs text-black font-mono font-bold text-xs uppercase tracking-wider shadow-[0_0_20px_var(--theme-glow)] hover:brightness-110 active:translate-y-0.5 transition-all cursor-pointer"
            >
              <span>{t("actions.newGameCta")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Card 2: Simulation Archives */}
          <div className="relative p-6 clip-chamfer-md border border-border/80 bg-card/70 backdrop-blur-md flex flex-col justify-between hover:border-primary/60 transition-all group">
            <div>
              <div className="h-10 w-10 clip-chamfer-xs bg-muted border border-border text-muted-foreground flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <FolderArchive className="h-5 w-5 text-primary" />
              </div>
              <h2 className="text-lg font-serif font-bold text-foreground uppercase tracking-wider mb-2">
                {t("actions.archivesTitle")}
              </h2>
              <p className="text-xs font-mono text-muted-foreground leading-relaxed mb-6">
                {t("actions.archivesDesc")}
              </p>
            </div>

            <Link
              href="/archives"
              className="w-full flex items-center justify-center gap-2 py-3 px-4 clip-chamfer-xs bg-muted/80 hover:bg-muted text-foreground border border-border font-mono font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              <span>{t("actions.archivesCta")}</span>
            </Link>
          </div>

          {/* Card 3: Terminal & Profile Settings */}
          <div className="relative p-6 clip-chamfer-md border border-border/80 bg-card/70 backdrop-blur-md flex flex-col justify-between hover:border-primary/60 transition-all group">
            <div>
              <div className="h-10 w-10 clip-chamfer-xs bg-muted border border-border text-muted-foreground flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <User className="h-5 w-5 text-primary" />
              </div>
              <h2 className="text-lg font-serif font-bold text-foreground uppercase tracking-wider mb-2">
                {t("actions.terminalTitle")}
              </h2>
              <p className="text-xs font-mono text-muted-foreground leading-relaxed mb-6">
                {t("actions.terminalDesc")}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className="flex-1 flex items-center justify-center py-3 px-4 clip-chamfer-xs bg-muted/80 hover:bg-muted text-foreground border border-border font-mono font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                <span>{t("actions.terminalCta")}</span>
              </Link>

              {viewer && (
                <button
                  type="button"
                  onClick={signOut}
                  aria-label={tAuth("badge.logout")}
                  className="px-3 py-3 clip-chamfer-xs bg-red-950/30 hover:bg-red-950/60 border border-red-500/40 text-red-300 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
