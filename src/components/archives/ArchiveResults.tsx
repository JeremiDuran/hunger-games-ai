import { Archive, SearchX, Trash2, type LucideIcon } from "lucide-react";
import { getNow, getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { TRASH_RETENTION_DAYS } from "@/lib/archives/trash";
import { listArchivedGames } from "@/lib/dal/archives";
import { archiveHref, type ArchiveSearch } from "@/lib/schemas/archives";
import { cn } from "@/lib/utils";
import { ArchiveList } from "./ArchiveList";

type EmptyReason = "noGames" | "noMatches" | "trash";

const EMPTY_STATES: Record<EmptyReason, { icon: LucideIcon; href: string }> = {
  noGames: { icon: Archive, href: "/setup" },
  noMatches: { icon: SearchX, href: "/archives" },
  trash: { icon: Trash2, href: "/archives" },
};

function getEmptyReason({ view, q, after }: ArchiveSearch): EmptyReason {
  if (q || after) return "noMatches";
  if (view === "trash") return "trash";
  return view === "all" ? "noGames" : "noMatches";
}

export async function ArchiveResults({ search }: { search: ArchiveSearch }) {
  const [t, now, { games, nextCursor }] = await Promise.all([
    getTranslations("archives"),
    getNow(),
    listArchivedGames(search),
  ]);

  if (games.length === 0) {
    const reason = getEmptyReason(search);
    const { icon: Icon, href } = EMPTY_STATES[reason];
    return (
      <div className="flex flex-col items-center gap-3 clip-chamfer-md border border-border/60 bg-card/80 px-6 py-16 text-center">
        <Icon className="size-10 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-serif font-bold uppercase tracking-wider">{t(`empty.${reason}.title`)}</h2>
        <p className="text-sm font-mono text-muted-foreground">{t(`empty.${reason}.body`)}</p>
        <Link href={href} className={cn(buttonVariants(), "mt-2 min-h-11 px-4")}>
          {t(`empty.${reason}.cta`)}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {search.view === "trash" && (
        <p className="text-sm text-muted-foreground">{t("list.trashNotice", { days: TRASH_RETENTION_DAYS })}</p>
      )}
      <ArchiveList games={games} view={search.view} now={now} />
      {(search.after || nextCursor) && (
        <nav aria-label={t("list.pagination")} className="flex flex-wrap justify-center gap-3">
          {search.after && (
            <Link href={archiveHref(search)} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-4")}>
              {t("list.firstPage")}
            </Link>
          )}
          {nextCursor && (
            <Link href={archiveHref(search, nextCursor)} className={cn(buttonVariants(), "min-h-11 px-4")}>
              {t("list.nextPage")}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
