import { Suspense } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ArchiveFilterBar } from "@/components/archives/ArchiveFilterBar";
import { ArchiveListSkeleton } from "@/components/archives/ArchiveListSkeleton";
import { ArchiveResults } from "@/components/archives/ArchiveResults";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requirePermanentUser } from "@/lib/dal/session";
import { archiveSearchParamsSchema } from "@/lib/schemas/archives";
import { cn } from "@/lib/utils";

export default async function ArchivesPage({ searchParams }: PageProps<"/[locale]/archives">) {
  await requirePermanentUser("/archives");

  const search = archiveSearchParamsSchema.parse(await searchParams);
  const t = await getTranslations("archives");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/lobby"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-mono text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("backToLobby")}
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wider uppercase">{t("title")}</h1>
          <p className="mt-1 text-sm font-mono text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Link href="/setup" className={cn(buttonVariants(), "min-h-11 px-4")}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          {t("newGame")}
        </Link>
      </div>

      <ArchiveFilterBar {...search} />

      {/* A new key shows the skeleton again whenever the filters or the page change. */}
      <Suspense key={JSON.stringify(search)} fallback={<ArchiveListSkeleton />}>
        <ArchiveResults search={search} />
      </Suspense>
    </div>
  );
}
