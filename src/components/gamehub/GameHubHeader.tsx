"use client";

import React from "react";
import { Link } from "@/i18n/navigation";
import {
  Radio,
  Play,
  RotateCcw,
  PlusCircle,
  Repeat2,
  ArrowLeft,
  FolderArchive,
  Flame,
  Award,
  MoreVertical,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface GameHubHeaderProps {
  gameId: string;
  simulationTitle: string;
  arenaName: string;
  status: "setup" | "in_progress" | "finished";
  liveRoute: string;
  isFinished: boolean;
  setupRoute: string;
  lobbyRoute: string;
}

export function GameHubHeader({
  gameId,
  simulationTitle,
  arenaName,
  status,
  liveRoute,
  isFinished,
  setupRoute,
  lobbyRoute,
}: GameHubHeaderProps) {
  const t = useTranslations("gamehub.header");

  const getStatusBadge = () => {
    switch (status) {
      case "in_progress":
        return {
          label: t("status.in_progress"),
          icon: <Radio className="h-3 w-3 animate-pulse text-emerald-400" />,
          className:
            "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]",
        };
      case "finished":
        return {
          label: t("status.finished"),
          icon: <Award className="h-3 w-3 text-amber-400" />,
          className:
            "bg-amber-500/15 border-amber-500/40 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]",
        };
      default:
        return {
          label: t("status.setup"),
          icon: <Flame className="h-3 w-3 text-primary" />,
          className: "bg-primary/10 border-primary/30 text-primary",
        };
    }
  };

  const badge = getStatusBadge();

  const primaryAction = isFinished
    ? { label: t("cta.replay"), icon: RotateCcw }
    : { label: t("cta.watchLive"), icon: Play };
  const PrimaryIcon = primaryAction.icon;

  const secondaryActions = [
    ...(isFinished ? [{ href: `/setup?from=${gameId}`, label: t("cta.rematch"), icon: Repeat2 }] : []),
    { href: "/archives", label: t("cta.archives"), icon: FolderArchive },
    { href: setupRoute, label: t("cta.setupNew"), icon: PlusCircle },
  ];

  return (
    <header className="w-full bg-card/85 backdrop-blur-md border-b border-border/80 px-4 sm:px-6 py-2 md:py-4 sticky top-0 z-30 shadow-sm">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 md:gap-4">
        {/* Left: Return link + Match title + Arena Lore */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={lobbyRoute}
            aria-label={t("cta.lobby")}
            className="h-11 w-11 rounded-full bg-muted/70 hover:bg-muted border border-border flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="line-clamp-2 md:line-clamp-none text-sm sm:text-lg md:text-xl font-serif font-black tracking-wider uppercase text-foreground leading-tight wrap-anywhere">
                {simulationTitle}
              </h1>

              {/* Status Badge. On a phone the victor banner or the live button already says it. */}
              <div
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 clip-chamfer-xs border text-xs font-mono font-bold uppercase tracking-wider ${badge.className}`}
              >
                {badge.icon}
                <span>{badge.label}</span>
              </div>
            </div>

            <p className="truncate text-xs font-mono text-primary font-medium tracking-wide mt-0.5">
              {arenaName}
            </p>
          </div>
        </div>

        {/* Right: Smart Route Action CTAs */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Live Arena / Replay CTA */}
          <Link
            href={liveRoute}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 md:px-3.5 py-2 clip-chamfer-xs bg-primary text-primary-foreground hover:bg-primary/90 font-mono font-bold text-xs uppercase tracking-wider shadow-sm transition-transform active:scale-[0.98]"
          >
            <PrimaryIcon className="h-4 w-4 md:h-3.5 md:w-3.5" aria-hidden="true" />
            <span className="sr-only md:not-sr-only">{primaryAction.label}</span>
          </Link>

          {secondaryActions.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="hidden md:inline-flex min-h-11 items-center gap-1.5 px-3 py-2 clip-chamfer-xs bg-muted/80 hover:bg-muted border border-border text-foreground hover:text-primary font-mono font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" className="size-11 md:hidden" />}
              aria-label={t("moreActions")}
            >
              <MoreVertical className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 md:hidden">
              <DropdownMenuGroup>
                {secondaryActions.map(({ href, label, icon: Icon }) => (
                  <DropdownMenuItem
                    key={href}
                    className="min-h-11 cursor-pointer gap-2.5 px-3"
                    render={<Link href={href} />}
                    nativeButton={false}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
