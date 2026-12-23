import { Play } from "lucide-react";
import { getFormatter, getNow, getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { listUnfinishedGames, type ArchivedGame } from "@/lib/dal/archives";
import { getCurrentUser } from "@/lib/dal/session";
import { cn } from "@/lib/utils";

const MAX_GAMES = 3;

/** Null when the games could not be read, so that a failure here does not take the whole lobby down. */
async function loadUnfinishedGames(): Promise<ArchivedGame[] | null> {
  try {
    return await listUnfinishedGames(MAX_GAMES);
  } catch (error) {
    console.error("[lobby] Could not load unfinished games", error);
    return null;
  }
}

export async function ContinueGames() {
  const user = await getCurrentUser();
  if (!user) return null;

  const games = await loadUnfinishedGames();
  if (games?.length === 0) return null;

  const [t, format, now] = await Promise.all([getTranslations("lobby.continue"), getFormatter(), getNow()]);

  return (
    <section aria-labelledby="continue-heading" className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="continue-heading" className="text-lg font-serif font-bold uppercase tracking-wider">
          {t("title")}
        </h2>
        {!user.isAnonymous && (
          <Link
            href={{ pathname: "/archives", query: { view: "in_progress" } }}
            className="inline-flex min-h-11 items-center text-sm font-mono text-primary underline-offset-4 hover:underline"
          >
            {t("viewAll")}
          </Link>
        )}
      </div>

      {games ? (
        <ul className="grid gap-4 md:grid-cols-3">
          {games.map((game) => (
            <li key={game.id} className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card/90 p-4">
              <div className="min-w-0">
                <h3 id={`continue-${game.id}`} className="font-serif font-bold wrap-anywhere">
                  {game.title}
                </h3>
                <p className="mt-1 text-sm font-mono text-primary wrap-anywhere">{game.arenaName}</p>
                <p className="mt-1 text-xs font-mono text-muted-foreground">
                  {t("summary", {
                    day: game.currentDay,
                    alive: game.aliveCount,
                    total: game.tributeCount,
                    when: format.relativeTime(new Date(game.lastPlayedAt), now),
                  })}
                </p>
              </div>
              <Link
                href={`/game/${game.id}`}
                aria-describedby={`continue-${game.id}`}
                className={cn(buttonVariants(), "mt-auto min-h-11")}
              >
                <Play data-icon="inline-start" aria-hidden="true" />
                {t("resume")}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm font-mono text-muted-foreground">{t("loadError")}</p>
      )}
    </section>
  );
}
