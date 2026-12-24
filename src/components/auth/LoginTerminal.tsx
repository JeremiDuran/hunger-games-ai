"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  KeyRound,
  Mail,
  RefreshCw,
  Shield,
  Sparkles,
  User,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { ThemeSidePanel } from "@/components/disclaimer/ThemeSidePanel";
import { BackgroundConstellation } from "@/components/landing/backgrounds/BackgroundConstellation";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { LEGAL } from "@/config/legal";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { Link, useRouter } from "@/i18n/navigation";
import { useA11y } from "@/lib/a11y/a11y-context";
import { register, requestPasswordReset, signIn } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/auth-context";
import { useAuthForm } from "@/lib/auth/use-auth-form";
import { passwordResetSchema, registerSchema, signInSchema } from "@/lib/schemas/auth";
import { useThemeEngine } from "@/lib/theme-context";
import { AuthField } from "./AuthField";
import { FormMessage } from "./FormMessage";
import { NewPasswordFields, PasswordField } from "./PasswordField";

const TABS = ["signin", "register"] as const;
type Mode = (typeof TABS)[number] | "recover";

const SUBMIT_ICONS: Record<Mode, LucideIcon> = { signin: KeyRound, register: Sparkles, recover: Mail };

interface LoginTerminalProps {
  /** Where to go after signing in: already checked to be a path of this app. */
  nextPath: string;
  hasCallbackError: boolean;
}

export function LoginTerminal({ nextPath, hasCallbackError }: LoginTerminalProps) {
  const t = useTranslations("auth");
  const router = useRouter();
  const { viewer } = useAuth();
  const { activePalette } = useThemeEngine();
  const { announcePolite } = useA11y();
  const { status, setStatus, isPending, submit } = useAuthForm();

  const [mode, setMode] = useState<Mode>("signin");
  const [showCallbackError, setShowCallbackError] = useState(hasCallbackError);

  const accentBackground = {
    background: `linear-gradient(to right, ${activePalette.accentHex}, ${activePalette.highlightHex})`,
  };
  const SubmitIcon = SUBMIT_ICONS[mode];
  const shownStatus = showCallbackError ? { type: "error" as const, text: t("messages.callbackFailed") } : status;
  const isInvalid = shownStatus?.type === "error";

  useKeyboardShortcuts({
    BACK_HOME: () => {
      announcePolite(t("returnToPerimeter"));
      router.push("/");
    },
  });

  const changeMode = (nextMode: Mode) => {
    setMode(nextMode);
    setStatus(null);
    setShowCallbackError(false);
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setShowCallbackError(false);

    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "");
    const email = read("email");

    switch (mode) {
      case "signin":
        return submit(signInSchema, { email, password: read("password") }, signIn, () => {
          announcePolite(t("messages.signinSuccess"));
          router.push(nextPath);
        });
      case "register":
        return submit(
          registerSchema,
          {
            username: read("username"),
            email,
            password: read("password"),
            confirmPassword: read("confirmPassword"),
          },
          register,
          () => t("messages.confirmEmail", { email })
        );
      case "recover":
        return submit(passwordResetSchema, { email }, requestPasswordReset, () => t("messages.resetSent", { email }));
    }
  };

  return (
    <div className="min-h-dvh relative flex flex-col justify-between overflow-x-clip bg-background text-foreground transition-colors duration-500 selection:bg-primary selection:text-primary-foreground">
      <BackgroundConstellation />
      <ThemeSidePanel />

      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between z-20">
        <Link
          href="/"
          aria-keyshortcuts="Escape"
          className="inline-flex min-h-11 items-center gap-2 text-xs font-mono text-muted-foreground hover:text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t("returnToPerimeter")}</span>
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] bg-muted text-muted-foreground border border-border rounded font-mono">
            Esc
          </kbd>
        </Link>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 clip-chamfer-xs bg-primary/10 border border-primary/40 text-primary text-xs font-mono">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("secureTerminal")}</span>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full flex items-center justify-center px-4 sm:px-6 py-8 z-20 outline-none"
      >
        <div className="relative w-full max-w-md mx-auto p-6 sm:p-8 clip-chamfer-md border-2 border-primary/60 bg-card/90 backdrop-blur-md shadow-[0_0_35px_var(--theme-glow),0_20px_50px_rgba(0,0,0,0.6)]">
          <div className="absolute top-0 inset-x-0 h-1.5 rounded-t transition-all duration-500" style={accentBackground} />

          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-primary/10 border border-primary/50 text-primary mb-3 shadow-[0_0_15px_var(--theme-glow)]">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-serif font-bold tracking-wider text-foreground uppercase">
              {t(`${mode}Title`)}
            </h1>
            <p className="text-xs font-mono text-muted-foreground mt-1">{t(`${mode}Subtitle`)}</p>
          </div>

          {viewer?.isGuest && mode === "register" && (
            <div className="mb-5 p-3.5 clip-chamfer-xs bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs font-mono flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
              <div>
                <strong className="block font-bold">{t("progressPreservationActive")}</strong>
                {t("progressPreservationDescription")}
              </div>
            </div>
          )}

          {mode !== "recover" && (
            <div
              role="group"
              aria-label={t("modeLabel")}
              className="grid grid-cols-2 gap-2 p-1 mb-6 bg-muted/60 clip-chamfer-xs border border-border text-xs font-mono"
            >
              {TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={mode === tab}
                  onClick={() => changeMode(tab)}
                  className={`min-h-11 py-2 px-3 text-center uppercase tracking-wider font-bold transition-all cursor-pointer ${
                    mode === tab
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(tab === "signin" ? "tabSignin" : "tabRegister")}
                </button>
              ))}
            </div>
          )}

          {/* The key empties the passwords when the visitor changes form. */}
          <form key={mode} onSubmit={handleSubmit} noValidate className="space-y-4">
            <FormMessage status={shownStatus} />

            {mode === "register" && (
              <AuthField
                id="username"
                name="username"
                icon={User}
                label={t("usernameLabel")}
                hint={t("usernameHint")}
                placeholder={t("usernamePlaceholder")}
                autoComplete="nickname"
                maxLength={30}
                required
                aria-invalid={isInvalid}
              />
            )}

            <AuthField
              id="email"
              name="email"
              type="email"
              icon={Mail}
              label={t("emailLabel")}
              placeholder={t("emailPlaceholder")}
              autoComplete="email"
              required
              aria-invalid={isInvalid}
            />

            {mode === "signin" && (
              <PasswordField
                id="password"
                name="password"
                label={t("passwordLabel")}
                autoComplete="current-password"
                aria-invalid={isInvalid}
              />
            )}
            {mode === "register" && <NewPasswordFields invalid={isInvalid} />}

            {mode === "register" && (
              <p className="text-xs font-mono text-muted-foreground">
                {t.rich("registerNotice", {
                  age: LEGAL.minimumAge,
                  privacy: (chunks) => (
                    <Link href="/privacy" className="text-primary underline underline-offset-4">
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            )}

            <button
              type="submit"
              disabled={isPending}
              style={accentBackground}
              className="w-full min-h-11 flex items-center justify-center gap-2 py-3 px-4 clip-chamfer-sm text-black font-mono font-bold text-xs sm:text-sm tracking-wider uppercase border border-yellow-300 shadow-[0_0_20px_var(--theme-glow)] hover:brightness-110 active:translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer mt-6"
            >
              {isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>{t("submitting")}</span>
                </>
              ) : (
                <>
                  <SubmitIcon className="h-4 w-4" aria-hidden="true" />
                  <span>{t(`${mode}Cta`)}</span>
                  <ArrowRight className="h-4 w-4 ml-1" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          {mode !== "register" && (
            <button
              type="button"
              onClick={() => changeMode(mode === "signin" ? "recover" : "signin")}
              className="mt-3 w-full min-h-11 text-xs font-mono text-muted-foreground hover:text-primary underline underline-offset-4 transition-colors cursor-pointer"
            >
              {t(mode === "signin" ? "forgotPassword" : "backToSignin")}
            </button>
          )}

          <div className="mt-4 pt-4 border-t border-border/50 text-center">
            <Link
              href="/setup"
              className="inline-flex min-h-11 items-center text-xs font-mono text-muted-foreground hover:text-primary transition-colors"
            >
              {t("guestBypass")}
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
