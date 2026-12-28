"use client";

import { ExternalLink, Skull, Swords, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { TributePortrait } from "@/components/tributes/TributePortrait";
import type { TributeDbRow } from "@/lib/arena/use-live-arena";
import { cn } from "@/lib/utils";

export interface TributeStandingsProps {
  tributes: TributeDbRow[];
  /** In the order in which they died, up to what the player has seen. */
  fallenIds: string[];
  killsByTribute: Map<string, number>;
}

/**
 * Who is still alive at the point of the story on screen. The rows of the tributes hold the state after the latest
 * phase, so their status and kills would give away what comes next.
 */
export function TributeStandings({ tributes, fallenIds, killsByTribute }: TributeStandingsProps) {
  const t = useTranslations("arena.standings");
  const tGame = useTranslations("game");

  const getKills = ({ id }: TributeDbRow) => killsByTribute.get(id) ?? 0;
  const living = tributes
    .filter(({ id }) => !fallenIds.includes(id))
    .sort((a, b) => getKills(b) - getKills(a) || a.district - b.district);
  const fallen = tributes
    .filter(({ id }) => fallenIds.includes(id))
    .sort((a, b) => fallenIds.indexOf(b.id) - fallenIds.indexOf(a.id));

  const groups = [
    { key: "living", members: living, isFallen: false },
    { key: "fallen", members: fallen, isFallen: true },
  ] as const;

  return (
    <div className="space-y-4">
      {groups.map(({ key, members, isFallen }) => (
        <div key={key} className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase text-muted-foreground">
            {isFallen && <Skull className="h-3 w-3" aria-hidden="true" />}
            {t(key, { count: members.length })}
          </h3>
          <ul className="space-y-2">
            {members.map((tribute) => (
              <li key={tribute.id} className="flex items-center gap-2.5">
                <div className="relative h-9 w-8 shrink-0 clip-chamfer-xs bg-background/80 overflow-hidden flex items-center justify-center">
                  {/* The name follows as text. */}
                  <TributePortrait
                    src={tribute.avatar_url}
                    alt=""
                    sizes="44px"
                    className={cn("object-cover object-top", isFallen && "grayscale brightness-75")}
                    fallback={<User className="h-4 w-4 text-muted-foreground/60" aria-hidden="true" />}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-sm font-serif font-bold leading-tight break-words",
                      isFallen ? "text-muted-foreground" : "text-foreground"
                    )}
                  >
                    {tribute.name}
                  </p>
                  <p className="text-xs font-mono text-muted-foreground">{tGame("district", { district: tribute.district })}</p>
                </div>
                {getKills(tribute) > 0 && (
                  <span className="flex shrink-0 items-center gap-1 text-xs font-mono font-bold text-foreground">
                    <Swords className="h-3 w-3 text-red-400" aria-hidden="true" />
                    {tGame("kills", { count: getKills(tribute) })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function GamehubLink({ href }: { href: string }) {
  const t = useTranslations("arena.standings");

  return (
    <Link
      href={href}
      className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-3 clip-chamfer-xs bg-muted/80 hover:bg-muted text-foreground hover:text-primary border border-border font-mono font-bold text-xs uppercase tracking-wider transition-colors"
    >
      {t("openHub")}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

/** The standings in the side column. Screens without room for it get the `ArenaStandingsSheet`. */
export function ArenaStandingsCard({ hubHref, ...standings }: TributeStandingsProps & { hubHref: string }) {
  const t = useTranslations("arena.standings");

  return (
    <section
      aria-labelledby="arena-standings-heading"
      className="flex min-h-64 flex-col clip-chamfer-md bg-card/85 border border-border/80 shadow-sm"
    >
      <h2
        id="arena-standings-heading"
        className="px-4 pt-4 pb-3 text-xs font-mono font-bold uppercase text-primary border-b border-border/60"
      >
        {t("title")}
      </h2>

      {/* Focusable, so that the arrow keys can scroll it. */}
      <div
        role="region"
        aria-labelledby="arena-standings-heading"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <TributeStandings {...standings} />
      </div>

      <div className="p-4 border-t border-border/60">
        <GamehubLink href={hubHref} />
      </div>
    </section>
  );
}
