"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Skull, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { TributePortrait } from "@/components/tributes/TributePortrait";
import type { GamePhaseDbRow, TributeDbRow } from "@/lib/arena/use-live-arena";
import type { FallenTribute } from "@/lib/arena/phase-navigation";

gsap.registerPlugin(useGSAP);

interface FallenCardProps {
  /** The day whose night has just ended. */
  dayNumber: number;
  /** In the order in which they died. */
  fallen: FallenTribute<GamePhaseDbRow>[];
  tributesMap: Map<string, TributeDbRow>;
  getPhaseTitle: (phase: GamePhaseDbRow) => string;
  isAnimated: boolean;
}

/** Everyone who died since the last morning. It stands between a night and the next day, and is not an event. */
export function FallenCard({ dayNumber, fallen, tributesMap, getPhaseTitle, isAnimated }: FallenCardProps) {
  const t = useTranslations("arena.fallen");
  const tGame = useTranslations("game");
  const listRef = useRef<HTMLUListElement>(null);

  useGSAP(
    () => {
      if (!isAnimated || !listRef.current) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("li", { opacity: 0, y: 16, duration: 0.6, stagger: 0.25, ease: "power2.out" });
      });
    },
    { scope: listRef }
  );

  const getCause = ({ killerId, threatName }: FallenTribute<GamePhaseDbRow>) => {
    const killer = killerId ? tributesMap.get(killerId)?.name : undefined;
    if (killer) return t("killedBy", { name: killer });
    return threatName ? t("lostTo", { name: threatName }) : t("lostToArena");
  };

  return (
    <section
      aria-labelledby="fallen-title"
      className="@container p-6 sm:p-8 clip-chamfer-md bg-card/90 backdrop-blur-md border border-border/80 space-y-6"
    >
      <div className="text-center space-y-2">
        <Skull className="h-8 w-8 mx-auto text-muted-foreground" aria-hidden="true" />
        <p className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
          {t("afterNight", { day: dayNumber })}
        </p>
        <h2 id="fallen-title" className="text-2xl sm:text-3xl font-serif font-black uppercase text-foreground">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("summary", { count: fallen.length })}</p>
      </div>

      {fallen.length > 0 && (
        <ul ref={listRef} className="grid grid-cols-2 @md:grid-cols-3 @2xl:grid-cols-4 gap-x-4 gap-y-6">
          {fallen.map((death) => {
            const tribute = tributesMap.get(death.tributeId);
            if (!tribute) return null;
            return (
              <li key={tribute.id} className="flex flex-col items-center text-center gap-1.5">
                <div className="relative w-24 h-28 clip-chamfer-sm bg-background/80 border-2 border-border/80 overflow-hidden flex items-center justify-center">
                  {/* The name follows as text. */}
                  <TributePortrait
                    src={tribute.avatar_url}
                    alt=""
                    sizes="96px"
                    className="object-cover object-top grayscale brightness-75"
                    fallback={<User className="h-10 w-10 text-muted-foreground/60" aria-hidden="true" />}
                  />
                </div>
                <h3 className="text-sm font-serif font-bold text-foreground break-words max-w-full">{tribute.name}</h3>
                <p className="text-xs font-mono text-muted-foreground">{tGame("district", { district: tribute.district })}</p>
                <p className="text-xs text-foreground break-words max-w-full">{getCause(death)}</p>
                <p className="text-xs font-mono text-muted-foreground">{getPhaseTitle(death.phase)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
